/* 必须 default import React：本仓库 Vite 无 plugin-react，JSX 走 classic
   runtime 编译为 React.createElement，漏 import 会在渲染时抛
   ReferenceError: React is not defined → 地图进兜底（2026-12-24 真机
   「地图打不开了」真根因，icons/links/main 都 import 了，唯独这里漏）。 */
import React, { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
/* worker 必须用打包出的独立文件，不能用默认 bundle 的 blob: worker：
   iOS 内置浏览器 / WKWebView 可能拦 blob worker，new Worker(blobUrl)
   同步抛 SecurityError，Map 构造随之失败、整页进兜底（2026-12-24
   真机「地图打不开了」）。官方 CSP 方式：import csp-worker 文件
   （Vite ?url 发射为独立 asset）+ setWorkerUrl，覆盖默认 blob URL。 */
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-csp-worker.js?url";
import { LAND_GEOJSON } from "./land.js";

maplibregl.setWorkerUrl(mapWorkerUrl);

/* props: cities [{name,count,lat,lng}]、places [{key,name,lat,lng,photo}]、
   command {nonce,kind:"globe"|"city"|"place",...}、selectedKey（城市|店名）、
   onPickCity / onSelectPlace / onStageChange / onTilesState / onUnavailable 回调。 */

/* 底图方案（2026-12-24 两次修复）：
   「地图未显示」：外部样式 URL 在真机 fetch 失败后 load 永不触发，地球/图层/
   飞行全被门控。现样式完全内联、零外部请求即可渲染：打包的世界陆地轮廓
   （land.js，Natural Earth 110m）自绘地球（冷白低饱和陆地 + 浅蓝海 +
   经纬网），城市气泡/聚合/店铺标记全是 DOM 标记（不用 glyphs 字体请求），
   压在画布之上，瓦片层盖不住也拦不住。
   「API key required」：真凶是 CARTO basemaps（basemaps.cartocdn.com）——
   它现在无 key 时返回 HTTP 200 的 PNG 报错瓦片（斜排文字 API KEY
   REQUIRED，约 2KB），旧探测只看 Image onload 就判可用，于是整层街道
   全是报错图。Esri 底图同属需 key 方向，一并移除。现只用免 key 的
   OpenStreetMap 系栅格源（官方 → osm.de → HOT，均为 WGS84、带 CORS、
   保留署名），深色模式靠 raster paint 压暗降饱和，不再找深色源。
   街道瓦片只是增强层：探测验过内容才叠加（见 probeTile），运行中连续
   失败自动换源；全部不可达时陆地骨架 + DOM 标记照常可见可点，
   绝不整块空白、绝不显示报错瓦片。 */
const OSM_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

function tileProviders() {
  return [
    {
      id: "osm",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      attribution: OSM_ATTRIBUTION,
      maxzoom: 19,
    },
    {
      id: "osm-de",
      tiles: ["https://tile.openstreetmap.de/{z}/{x}/{y}.png"],
      attribution: OSM_ATTRIBUTION,
      maxzoom: 18,
    },
    {
      id: "osm-hot",
      tiles: ["a", "b", "c"].map((s) => `https://tile-${s}.openstreetmap.fr/hot/{z}/{x}/{y}.png`),
      attribution: `${OSM_ATTRIBUTION} · Tiles style by <a href="https://www.hotosm.org/" target="_blank" rel="noopener">HOT</a>`,
      maxzoom: 18,
    },
  ];
}

/** 上海 z12 瓦片坐标，用作瓦片源可达性探测 */
function probeUrl(template) {
  const z = 12;
  const lng = 121.47;
  const lat = 31.23;
  const x = Math.floor(((lng + 180) / 360) * 2 ** z);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * 2 ** z);
  return template.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
}

/* 探测不能只看「图片加载成功」：需 key / 被拦截的源会返回 HTTP 200 的
   报错瓦片图（CARTO 的 API KEY REQUIRED、OSM 的 403 Access blocked），
   onload 照样触发。必须验内容：状态码、Content-Type 是图片、体积、
   以及像素构成。探针固定取上海 z12 密集城区瓦片，真街道图体积
   ≥28KB、主色占比 ≤7%（2026-12-24 实测三源）；报错图 ≤7KB、
   主色占比 ≥57%。阈值取中间：<8KB 或主色 >35% 一律判失败换源。 */
async function probeTile(url, timeoutMs = 6000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return false;
    if (!(res.headers.get("content-type") ?? "").startsWith("image/")) return false;
    const blob = await res.blob();
    if (blob.size < 8000) return false;
    return await looksLikeStreetTile(blob);
  } catch {
    return false;
  }
}

async function looksLikeStreetTile(blob) {
  const bitmap = await decodeImage(blob);
  if (!bitmap) return false;
  try {
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return false;
    ctx.drawImage(bitmap, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    const counts = new Map();
    let dominant = 0;
    for (let i = 0; i < data.length; i += 4) {
      const key = (((data[i] ?? 0) >> 3) << 10) | (((data[i + 1] ?? 0) >> 3) << 5) | ((data[i + 2] ?? 0) >> 3);
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      if (n > dominant) dominant = n;
    }
    return dominant / (size * size) <= 0.35;
  } catch {
    return false;
  } finally {
    if ("close" in bitmap) bitmap.close();
  }
}

function decodeImage(blob) {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(blob).catch(() => decodeViaImageElement(blob));
  }
  return decodeViaImageElement(blob);
}

function decodeViaImageElement(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

const GLOBE_CENTER = [110, 30];
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 地球直径约占容器短边 92% 时的 zoom（globe 投影下世界宽 512·2^z px，直径≈宽/π） */
function globeZoom(el) {
  const target = Math.min(el.clientWidth, el.clientHeight) * 0.94;
  return Math.max(1.1, Math.min(2.6, Math.log2((target * Math.PI) / 512)));
}

/** 全景 zoom：globe 按球直径，mercator 降级时按世界宽贴合容器宽 */
function homeZoom(el, projection) {
  if (projection === "globe") return globeZoom(el);
  return Math.max(0, Math.min(2, Math.log2(Math.max(el.clientWidth, 256) / 512)));
}

function angularDistance(aLat, aLng, bLat, bLng) {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return (2 * Math.asin(Math.min(1, Math.sqrt(h)))) / rad;
}

function placesGeoJson(places) {
  return {
    type: "FeatureCollection",
    features: places.map((p) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      properties: { key: p.key, name: p.name },
    })),
  };
}

/** 经纬网（每 20°），自绘地球的球面骨架 */
function graticuleGeoJson() {
  const features = [];
  for (let lng = -180; lng < 180; lng += 20) {
    const coords = [];
    for (let lat = -80; lat <= 80; lat += 4) coords.push([lng, lat]);
    features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } });
  }
  for (let lat = -60; lat <= 80; lat += 20) {
    const coords = [];
    for (let lng = -180; lng <= 180; lng += 4) coords.push([lng, lat]);
    features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } });
  }
  return { type: "FeatureCollection", features };
}

function inlineStyle(dark, places, projection = "globe") {
  const sea = dark ? "#16222f" : "#d9e7f3";
  const land = dark ? "#33413c" : "#eef2ec";
  const coast = dark ? "#5a6f66" : "#a9bda9";
  const grat = dark ? "rgba(150,180,210,0.22)" : "rgba(110,145,180,0.32)";
  return {
    version: 8,
    projection: { type: projection },
    sources: {
      land: { type: "geojson", data: LAND_GEOJSON, attribution: "陆地轮廓 Natural Earth" },
      graticule: { type: "geojson", data: graticuleGeoJson() },
      places: {
        type: "geojson",
        data: placesGeoJson(places),
        cluster: true,
        clusterMaxZoom: 13,
        clusterRadius: 52,
      },
    },
    layers: [
      { id: "sea", type: "background", paint: { "background-color": sea } },
      {
        id: "land-fill",
        type: "fill",
        source: "land",
        paint: { "fill-color": land, "fill-opacity": 1 },
      },
      {
        id: "land-line",
        type: "line",
        source: "land",
        paint: { "line-color": coast, "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.7, 6, 1.4] },
      },
      {
        id: "graticule",
        type: "line",
        source: "graticule",
        maxzoom: 6,
        paint: {
          "line-color": grat,
          "line-width": 0.6,
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 4.5, 1, 6, 0],
        },
      },
      {
        id: "clusters",
        type: "circle",
        source: "places",
        filter: ["has", "point_count"],
        minzoom: 5,
        paint: {
          "circle-color": dark ? "#7d9cc4" : "#536d91",
          "circle-radius": ["step", ["get", "point_count"], 19, 10, 22, 30, 27],
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#ffffff",
          "circle-opacity": 0.92,
        },
      },
    ],
  };
}

export function MapLibreMap({
  cities,
  places,
  command,
  selectedKey,
  onPickCity,
  onSelectPlace,
  onStageChange,
  onTilesState,
  onUnavailable,
}) {
  const hostRef = useRef(null);
  const mapRef = useRef(null);
  const loadedRef = useRef(false);
  const cityMarkersRef = useRef(new Map());
  const placeMarkersRef = useRef(new Map());
  const clusterMarkersRef = useRef(new Map());
  const propsRef = useRef({ cities, places, selectedKey, onPickCity, onSelectPlace, onStageChange, onTilesState, onUnavailable });
  propsRef.current = { cities, places, selectedKey, onPickCity, onSelectPlace, onStageChange, onTilesState, onUnavailable };
  const commandRef = useRef(command);
  commandRef.current = command;
  const stageRef = useRef("globe");
  /* 实际生效的投影（构造降级后可能是 mercator） */
  const projectionRef = useRef("globe");
  const runCommandRef = useRef(null);
  const syncRef = useRef(null);

  /* 地图搭建（只跑一次）：内联样式单引擎 globe 投影，放大自动融合成街道平面图。
     地球/陆地/气泡不依赖任何外部请求；街道瓦片探测成功后才叠加。
     构造降级链（2026-12-24 真机「地图打不开了」：iPhone 内置浏览器里
     new Map() 同步抛错被旧 catch 吞掉、直接进兜底）：globe 失败 →
     mercator 重试（气泡/flyTo 照常，只是全景是平面世界图）→ 再失败关
     antialias / failIfMajorPerformanceCaveat 并放弃 high-performance
     GPU 偏好重试。任一成功就正常进地图；全灭才 onUnavailable，并把
     原始错误打到 console + 附在兜底文案小字里，方便真机截图定位。 */
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const attempts = [
      { label: "globe", projection: "globe" },
      { label: "mercator", projection: "mercator" },
      {
        label: "mercator-lowpower",
        projection: "mercator",
        canvasContextAttributes: {
          antialias: false,
          failIfMajorPerformanceCaveat: false,
          powerPreference: "default",
        },
      },
    ];
    const failures = [];
    const created = (() => {
      for (const attempt of attempts) {
        try {
          /* 上一次失败可能已往容器里塞了 canvas/控件，清掉再重试 */
          host.replaceChildren();
          const instance = new maplibregl.Map({
            container: host,
            style: inlineStyle(dark, propsRef.current.places, attempt.projection),
            center: GLOBE_CENTER,
            zoom: homeZoom(host, attempt.projection),
            minZoom: attempt.projection === "globe" ? 1 : 0,
            maxZoom: 18,
            attributionControl: { compact: true },
            pitchWithRotate: false,
            touchPitch: false,
            dragRotate: false,
            ...(attempt.canvasContextAttributes
              ? { canvasContextAttributes: attempt.canvasContextAttributes }
              : {}),
          });
          if (failures.length) {
            console.warn(`[cuifan-map] 地图以 ${attempt.label} 降级模式启动`);
          }
          return { map: instance, projection: attempt.projection };
        } catch (err) {
          console.error(`[cuifan-map] Map 构造失败（${attempt.label}）`, err);
          failures.push(`${attempt.label}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      return null;
    })();
    if (!created) {
      propsRef.current.onUnavailable(failures.join(" · "));
      return;
    }
    const map = created.map;
    const projection = created.projection;
    projectionRef.current = projection;
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    map.keyboard.disable();

    let rafPending = false;
    let disposed = false;

    const paintSelected = () => {
      const sel = propsRef.current.selectedKey;
      for (const [id, { el }] of placeMarkersRef.current) {
        el.classList.toggle("is-selected", id === sel);
      }
    };

    const syncPlaceMarkers = () => {
      const zoom = map.getZoom();
      const markers = placeMarkersRef.current;
      const clusters = clusterMarkersRef.current;
      if (zoom < 5 || !map.getSource("places")) {
        for (const { marker } of markers.values()) marker.remove();
        markers.clear();
        for (const { marker } of clusters.values()) marker.remove();
        clusters.clear();
        return;
      }
      /* 聚合数字用 DOM 标记（不用 symbol/glyphs，离线也能显示） */
      const clusterFeatures = map.querySourceFeatures("places", { filter: ["has", "point_count"] });
      const seenClusters = new Set();
      for (const f of clusterFeatures) {
        if (f.geometry.type !== "Point") continue;
        const coords = f.geometry.coordinates;
        const key = `${f.properties?.cluster_id}@${coords[0].toFixed(4)},${coords[1].toFixed(4)}`;
        if (seenClusters.has(key)) continue;
        seenClusters.add(key);
        if (clusters.has(key)) continue;
        const count = Number(f.properties?.point_count ?? 0);
        const el = document.createElement("button");
        el.type = "button";
        el.className = "cuifan-cluster-marker";
        el.textContent = String(count);
        el.setAttribute("aria-label", `展开聚合的 ${count} 家店`);
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          const source = map.getSource("places");
          if (!source) return;
          void source.getClusterExpansionZoom(Number(f.properties?.cluster_id)).then((z) => {
            map.easeTo({ center: coords, zoom: Math.min(z + 0.5, 16), duration: reducedMotion() ? 0 : 700 });
          });
        });
        const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(coords).addTo(map);
        clusters.set(key, { marker, el });
      }
      for (const [key, { marker }] of clusters) {
        if (!seenClusters.has(key)) {
          marker.remove();
          clusters.delete(key);
        }
      }

      const features = map.querySourceFeatures("places", { filter: ["!", ["has", "point_count"]] });
      const byId = new Map(propsRef.current.places.map((p) => [p.key, p]));
      const seen = new Set();
      for (const f of features) {
        const id = String(f.properties?.key ?? "");
        const place = byId.get(id);
        if (!place || seen.has(id)) continue;
        seen.add(id);
        if (markers.has(id)) continue;
        const el = document.createElement("button");
        el.type = "button";
        el.className = "cuifan-place-marker";
        el.setAttribute("aria-label", `查看 ${place.name}`);
        if (place.photo) {
          const img = document.createElement("img");
          img.src = place.photo;
          img.alt = "";
          img.loading = "lazy";
          el.appendChild(img);
        } else {
          const span = document.createElement("span");
          span.textContent = place.name.slice(0, 1);
          el.appendChild(span);
        }
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          propsRef.current.onSelectPlace(place.key);
          /* 把标记移到信息面板上方，避免被底部面板盖住 */
          map.easeTo({
            center: [place.lng, place.lat],
            offset: [0, window.innerWidth < 640 ? -150 : -60],
            duration: reducedMotion() ? 0 : 550,
          });
        });
        const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([place.lng, place.lat]).addTo(map);
        markers.set(id, { marker, el });
      }
      for (const [id, { marker }] of markers) {
        if (!seen.has(id)) {
          marker.remove();
          markers.delete(id);
        }
      }
      paintSelected();
    };

    const syncCityBubbles = () => {
      const zoom = map.getZoom();
      const center = map.getCenter();
      for (const { el, city } of cityMarkersRef.current.values()) {
        /* 地球背面（与中心角距 > 82°）和放大到城市级后隐藏气泡 */
        /* mercator 降级是平面图，没有背面，气泡全显示 */
        const backside =
          projection === "globe" &&
          zoom < 4.8 &&
          angularDistance(center.lat, center.lng, city.lat, city.lng) > 82;
        el.style.display = zoom >= 5.5 || backside ? "none" : "";
      }
    };

    const syncStage = () => {
      const stage = map.getZoom() < 4.8 ? "globe" : "city";
      if (stage !== stageRef.current) {
        stageRef.current = stage;
        propsRef.current.onStageChange(stage);
      }
    };

    const scheduleSync = () => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        if (disposed) return;
        syncPlaceMarkers();
        syncCityBubbles();
        syncStage();
      });
    };
    syncRef.current = scheduleSync;

    /* 街道瓦片：并行探测（验内容，报错瓦片判失败）、按优先级选第一个
       真街道源；运行中连续失败自动换源并重新探测其余源；全部不可达
       只报状态，陆地骨架 + DOM 标记继续工作。 */
    const providers = tileProviders();
    let activeProvider = null;
    let tileErrors = 0;
    let switching = false;
    const reachable = new Map();

    const applyStreets = (provider) => {
      if (disposed || !loadedRef.current) return;
      if (map.getLayer("streets")) map.removeLayer("streets");
      if (map.getSource("streets")) map.removeSource("streets");
      activeProvider = provider;
      tileErrors = 0;
      if (provider) {
        map.addSource("streets", {
          type: "raster",
          tiles: provider.tiles,
          tileSize: 256,
          maxzoom: provider.maxzoom,
          attribution: provider.attribution,
        });
        map.addLayer(
          {
            id: "streets",
            type: "raster",
            source: "streets",
            minzoom: 4,
            paint: {
              /* 地球级完全透明，飞入城市才淡入；DOM 气泡/标记在画布之上，
                 瓦片层永远盖不住它们 */
              "raster-opacity": ["interpolate", ["linear"], ["zoom"], 4.5, 0, 6.5, 1],
              "raster-fade-duration": 300,
              /* OSM 标准图偏艳：浅色降饱和贴合冷白低饱和，深色再压暗 */
              "raster-saturation": dark ? -0.7 : -0.45,
              "raster-brightness-max": dark ? 0.72 : 0.98,
              "raster-contrast": dark ? 0.05 : 0,
            },
          },
          "clusters",
        );
        /* 街道图进来后陆地填充退场，避免盖住街道 */
        map.setPaintProperty("land-fill", "fill-opacity", [
          "interpolate", ["linear"], ["zoom"], 5, 1, 7.5, 0.06,
        ]);
        map.setPaintProperty("land-line", "line-opacity", [
          "interpolate", ["linear"], ["zoom"], 5, 1, 8, 0.2,
        ]);
        propsRef.current.onTilesState("ready");
      } else {
        map.setPaintProperty("land-fill", "fill-opacity", 1);
        map.setPaintProperty("land-line", "line-opacity", 1);
        propsRef.current.onTilesState("unavailable");
      }
    };

    const pickProvider = () => {
      const next = providers.find((p) => reachable.get(p.id) && p.id !== activeProvider?.id);
      applyStreets(next ?? null);
    };

    /* 运行中当前源坏掉：先用启动探测结果换源；没有现成可达源时
       重新探测其余源（启动时可能只是瞬时超时），仍全灭才撤街道层，
       回到陆地骨架 + DOM 标记。 */
    const switchProvider = async () => {
      if (switching || disposed) return;
      switching = true;
      try {
        const failedId = activeProvider?.id;
        if (failedId) reachable.set(failedId, false);
        if (providers.some((p) => reachable.get(p.id) && p.id !== failedId)) {
          pickProvider();
          return;
        }
        await Promise.all(
          providers
            .filter((p) => p.id !== failedId)
            .map(async (p) => {
              reachable.set(p.id, await probeTile(probeUrl(p.tiles[0])));
            }),
        );
        if (!disposed) pickProvider();
      } finally {
        switching = false;
      }
    };

    void Promise.all(
      providers.map(async (p) => {
        reachable.set(p.id, await probeTile(probeUrl(p.tiles[0])));
      }),
    ).then(() => {
      if (disposed) return;
      if (loadedRef.current) pickProvider();
      /* 未 load 时由 load 回调 pickProvider */
    });

    map.on("load", () => {
      loadedRef.current = true;
      /* mercator 降级时不要再切回 globe（那正是构造失败的路径） */
      if (projection === "globe") {
        try {
          map.setProjection({ type: "globe" });
        } catch {
          /* 样式里已声明 globe 投影 */
        }
        try {
          map.setSky({
            "sky-color": dark ? "#16222f" : "#cfe0ef",
            "horizon-color": dark ? "#22344a" : "#e8f1f8",
            "fog-color": dark ? "#16222f" : "#d9e7f3",
            "atmosphere-blend": 0.55,
          });
        } catch {
          /* 不支持 sky 时忽略，背景层即海色 */
        }
      }
      if (reachable.size === providers.length) pickProvider();
      runCommand(commandRef.current, true);
      scheduleSync();
    });
    map.on("error", (e) => {
      /* 街道瓦片连续失败 → 换下一个可达源；其余错误不影响自绘地球 */
      const sourceId = e.sourceId;
      if (sourceId === "streets" && activeProvider && !switching) {
        tileErrors += 1;
        if (tileErrors >= 14) void switchProvider();
      }
    });
    map.on("move", scheduleSync);
    map.on("zoom", scheduleSync);
    map.on("moveend", scheduleSync);
    map.on("sourcedata", scheduleSync);
    map.on("idle", scheduleSync);
    map.on("click", (e) => {
      const hits = map.queryRenderedFeatures(e.point, { layers: map.getLayer("clusters") ? ["clusters"] : [] });
      if (!hits.length) propsRef.current.onSelectPlace(null);
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(host);

    function runCommand(cmd, initial = false) {
      const reduce = reducedMotion();
      if (cmd.kind === "globe") {
        const opts = { center: GLOBE_CENTER, zoom: homeZoom(host, projection), bearing: 0, pitch: 0 };
        if (reduce || initial) map.jumpTo(opts);
        else map.flyTo({ ...opts, duration: 2000, essential: true, curve: 1.25 });
        return;
      }
      if (cmd.kind === "place") {
        const opts = {
          center: [cmd.place.lng, cmd.place.lat],
          zoom: 15.5,
          bearing: 0,
          pitch: 0,
          offset: [0, window.innerWidth < 640 ? -150 : -60],
        };
        if (reduce) map.jumpTo(opts);
        else map.flyTo({ ...opts, duration: 2600, essential: true, curve: 1.3 });
        return;
      }
      const pts = cmd.places;
      if (!pts.length) return;
      const bounds = new maplibregl.LngLatBounds();
      for (const p of pts) bounds.extend([p.lng, p.lat]);
      map.fitBounds(bounds, {
        padding: { top: 190, bottom: 120, left: 52, right: 52 },
        maxZoom: 13.5,
        duration: reduce ? 0 : 2600,
        essential: true,
        curve: 1.3,
      });
    }
    runCommandRef.current = runCommand;

    return () => {
      disposed = true;
      ro.disconnect();
      cityMarkersRef.current.clear();
      placeMarkersRef.current.clear();
      clusterMarkersRef.current.clear();
      map.remove();
      mapRef.current = null;
      loadedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 飞行命令（load 前到达的由 load 回调执行最新一条） */
  const firstCommand = useRef(true);
  useEffect(() => {
    if (firstCommand.current) {
      firstCommand.current = false;
      return;
    }
    if (loadedRef.current) runCommandRef.current?.(command);
  }, [command]);

  /* 城市气泡 DOM 标记：地图对象一建好就挂，不等瓦片/样式网络请求 */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = cityMarkersRef.current;
    const seen = new Set();
    /* 店数少的先建、多的后建，DOM 顺序让大城市气泡压在上层不被遮住 */
    for (const city of [...cities].sort((a, b) => a.count - b.count)) {
      seen.add(city.name);
      const existing = markers.get(city.name);
      if (existing) {
        existing.city = city;
        const badge = existing.el.querySelector("[data-count]");
        if (badge) badge.textContent = String(city.count);
        continue;
      }
      const el = document.createElement("button");
      el.type = "button";
      el.className = "cuifan-city-bubble";
      el.setAttribute("aria-label", `进入${city.name}地图，${city.count} 家店`);
      const name = document.createElement("span");
      name.className = "cuifan-city-name";
      name.textContent = city.name;
      const badge = document.createElement("span");
      badge.className = "cuifan-city-count";
      badge.dataset.count = "1";
      badge.textContent = String(city.count);
      el.append(name, badge);
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        propsRef.current.onPickCity(city.name);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -6] })
        .setLngLat([city.lng, city.lat])
        .addTo(map);
      markers.set(city.name, { marker, el, city });
    }
    for (const [name, { marker }] of markers) {
      if (!seen.has(name)) {
        marker.remove();
        markers.delete(name);
      }
    }
    syncRef.current?.();
  }, [cities]);

  /* 店铺集合变化（筛选/搜索/城市）→ 更新聚合源，旧照片/聚合标记清掉重建 */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const source = map.getSource("places");
    if (source) source.setData(placesGeoJson(places));
    for (const { marker } of placeMarkersRef.current.values()) marker.remove();
    placeMarkersRef.current.clear();
    for (const { marker } of clusterMarkersRef.current.values()) marker.remove();
    clusterMarkersRef.current.clear();
    const t = setTimeout(() => syncRef.current?.(), 350);
    return () => clearTimeout(t);
  }, [places]);

  /* 选中态描边 */
  useEffect(() => {
    for (const [id, { el }] of placeMarkersRef.current) {
      el.classList.toggle("is-selected", id === selectedKey);
    }
  }, [selectedKey]);

  /* 内联定位而非 Tailwind 类：maplibre-gl.css 的 .maplibregl-map{position:relative}
     是无层 CSS，会胜过 Tailwind @layer utilities 里的 .absolute，导致容器高度塌成 0、
     overflow:hidden 把地球/气泡/控件全裁掉（2026-12-24「地图未显示」真根因）。 */
  return (
    <div
      ref={hostRef}
      style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
      aria-label="脆饭地图：地球与城市街道图"
      role="application"
    />
  );
}
