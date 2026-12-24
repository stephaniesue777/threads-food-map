/* 必须 default import React：本仓库 Vite 无 plugin-react，JSX 走 classic
   runtime 编译为 React.createElement，漏 import 会在渲染时抛
   ReferenceError: React is not defined（2026-12-24 真机教训）。 */
import React, { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
/* worker 必须用打包出的独立文件，不能用默认 bundle 的 blob: worker：
   iOS 内置浏览器 / WKWebView 可能拦 blob worker。官方 CSP 方式：
   import csp-worker 文件（Vite ?url 发射为独立 asset）+ setWorkerUrl。 */
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-csp-worker.js?url";

maplibregl.setWorkerUrl(mapWorkerUrl);
/* worker 说明：GitHub Pages 导出版按官方 CSP 方式 import
   maplibre-gl-csp-worker.js?url + setWorkerUrl（独立文件，不走 blob:，
   iOS 内置浏览器可能拦 blob worker 同步抛错）。Space 打包只允许一个
   JS bundle，worker 文件进不来，只能用默认 bundle 的 blob worker；
   若真机仍失败，兜底小字会带出原始错误定位。 */
import { LAND_GEOJSON } from "./land.js";
const OSM_ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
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
        if (!res.ok)
            return false;
        if (!(res.headers.get("content-type") ?? "").startsWith("image/"))
            return false;
        const blob = await res.blob();
        if (blob.size < 8000)
            return false;
        return await looksLikeStreetTile(blob);
    }
    catch {
        return false;
    }
}
async function looksLikeStreetTile(blob) {
    const bitmap = await decodeImage(blob);
    if (!bitmap)
        return false;
    try {
        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx)
            return false;
        ctx.drawImage(bitmap, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const counts = new Map();
        let dominant = 0;
        for (let i = 0; i < data.length; i += 4) {
            const key = (((data[i] ?? 0) >> 3) << 10) | (((data[i + 1] ?? 0) >> 3) << 5) | ((data[i + 2] ?? 0) >> 3);
            const n = (counts.get(key) ?? 0) + 1;
            counts.set(key, n);
            if (n > dominant)
                dominant = n;
        }
        return dominant / (size * size) <= 0.35;
    }
    catch {
        return false;
    }
    finally {
        if ("close" in bitmap)
            bitmap.close();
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
/* 全图统一缓动（飞入/缩放/聚合展开/点选）：easeOutCubic，起步快、落点稳 */
const EASE = (t) => 1 - Math.pow(1 - t, 3);
/** 地球直径约占容器短边 92% 时的 zoom（globe 投影下世界宽 512·2^z px，直径≈宽/π） */
function globeZoom(el) {
    const target = Math.min(el.clientWidth, el.clientHeight) * 0.94;
    return Math.max(1.1, Math.min(2.6, Math.log2((target * Math.PI) / 512)));
}
/** 全景 zoom：globe 按球直径，mercator 降级时按世界宽贴合容器宽 */
function homeZoom(el, projection) {
    if (projection === "globe")
        return globeZoom(el);
    return Math.max(0, Math.min(2, Math.log2(Math.max(el.clientWidth, 256) / 512)));
}
/* 聚合代表店：clusterProperties 用 min 聚合 rep_key——有图店编码为 -id、
   无图店为 100000+id，min 即「优先有图、其次 id 最小」；图层 icon-image
   表达式再把 rep 解码回 place-<id>。 */
const repKey = (p) => (p.photo ? -p.id : 100000 + p.id);
const REP_ICON_EXPR = [
    "concat",
    "place-",
    ["to-string", ["case", ["<", ["get", "rep"], 0], ["*", -1, ["get", "rep"]], ["-", ["get", "rep"], 100000]]],
];
/* 展示层坐标微抖：不少店只有区中心坐标、多家同点叠成一坨。
   按 id 确定性散开约 40–90m（黄金角螺旋），只影响标记展示，
   原始坐标/导航链接不动；同点店在街道级能彼此分开。 */
function jittered(p) {
    const angle = (p.id * 2.399963) % (Math.PI * 2);
    const r = 0.00035 + ((p.id * 37) % 10) * 0.00006;
    return [p.lng + Math.cos(angle) * r, p.lat + Math.sin(angle) * r * 0.85];
}
function placesGeoJson(places) {
    return {
        type: "FeatureCollection",
        features: places.map((p) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: jittered(p) },
            properties: { id: p.id, name: p.name, category: p.category || "脆饭", rep_key: repKey(p) },
        })),
    };
}
function citiesGeoJson(cities) {
    return {
        type: "FeatureCollection",
        features: cities.map((c) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [c.lng, c.lat] },
            properties: { name: c.name, count: c.count },
        })),
    };
}
/** 经纬网（每 20°），自绘地球的球面骨架 */
function graticuleGeoJson() {
    const features = [];
    for (let lng = -180; lng < 180; lng += 20) {
        const coords = [];
        for (let lat = -80; lat <= 80; lat += 4)
            coords.push([lng, lat]);
        features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } });
    }
    for (let lat = -60; lat <= 80; lat += 20) {
        const coords = [];
        for (let lng = -180; lng <= 180; lng += 4)
            coords.push([lng, lat]);
        features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } });
    }
    return { type: "FeatureCollection", features };
}
/* 气泡 icon 尺寸分级（icon-size 随 zoom 插值，GL 内完成、无 DOM tier 类）：
   远看小圆点（z<11 约 25px）、中看照片（42px）、近看大照片+菜系标签
   （z≥13 约 52px + label 层）。icon 本体 120×136 canvas、pixelRatio 2，
   显示 60×68，圆形照片直径 46px（icon-size 1 时）。 */
const PLACE_ICON_SIZE = ["interpolate", ["linear"], ["zoom"], 5, 0.42, 11, 0.45, 12, 0.68, 13, 0.88, 15, 1.05, 18, 1.05];
const CLUSTER_ICON_SIZE = ["interpolate", ["linear"], ["zoom"], 5, 0.7, 11, 0.8, 14, 0.95, 18, 0.95];
function inlineStyle(dark, places, cities, projection = "globe") {
    const sea = dark ? "#16222f" : "#d9e7f3";
    const land = dark ? "#33413c" : "#eef2ec";
    const coast = dark ? "#5a6f66" : "#a9bda9";
    const grat = dark ? "rgba(150,180,210,0.22)" : "rgba(110,145,180,0.32)";
    const accent = dark ? "#b4c9e6" : "#536d91";
    const symbolBase = {
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
    };
    return {
        version: 8,
        /* globe 默认在 zoom 11→12 才融合成 mercator，上海城市级（z≈10.5）
           双指放大正好穿过融合段：底图 shader 插值与捏合锚点口径不一致、
           锚点漂移（MapLibre 已知问题 PR #8095）。把融合提前到 z4.2→5.8
           （地球飞入城市途中完成），城市/街道级永远纯 mercator，
           捏合锚点严格贴手指。 */
        projection: {
            type: projection === "globe"
                ? ["interpolate", ["linear"], ["zoom"], 4.2, "vertical-perspective", 5.8, "mercator"]
                : "mercator",
        },
        /* sky 写进样式本体：setStyle 合并矢量底图时随 previous 保留，
           不靠 load 后 setSky 的运行时状态 */
        ...(projection === "globe"
            ? {
                sky: {
                    "sky-color": dark ? "#16222f" : "#cfe0ef",
                    "horizon-color": dark ? "#22344a" : "#e8f1f8",
                    "fog-color": dark ? "#16222f" : "#d9e7f3",
                    "atmosphere-blend": 0.55,
                },
            }
            : {}),
        sources: {
            land: { type: "geojson", data: LAND_GEOJSON, attribution: "陆地轮廓 Natural Earth" },
            graticule: { type: "geojson", data: graticuleGeoJson() },
            cities: { type: "geojson", data: citiesGeoJson(cities) },
            places: {
                type: "geojson",
                data: placesGeoJson(places),
                cluster: true,
                clusterMaxZoom: 16,
                clusterRadius: 50,
                clusterProperties: { rep: ["min", ["get", "rep_key"]] },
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
                /* 城市气泡（地球级）：pill icon 内嵌小头像+城市名+店数角标，
                   放大到城市级自动退场（maxzoom）。globe 投影下背面半球的
                   symbol 由投影裁剪，不会透过地球显示。 */
                id: "city-bubbles",
                type: "symbol",
                source: "cities",
                maxzoom: 5.5,
                layout: {
                    ...symbolBase,
                    "icon-image": ["concat", "city-", ["get", "name"]],
                    "icon-anchor": "bottom",
                    "icon-offset": [0, -4],
                    "symbol-sort-key": ["get", "count"],
                },
            },
            {
                /* 聚合：代表店照片气泡（有图优先）+ 数量角标 icon。
                   街道瓦片层插在本层之下，标记永远压在底图之上。 */
                id: "clusters",
                type: "symbol",
                source: "places",
                filter: ["has", "point_count"],
                minzoom: 5,
                layout: {
                    ...symbolBase,
                    "icon-image": REP_ICON_EXPR,
                    "icon-anchor": "bottom",
                    "icon-size": CLUSTER_ICON_SIZE,
                },
            },
            {
                id: "cluster-counts",
                type: "symbol",
                source: "places",
                filter: ["has", "point_count"],
                minzoom: 5,
                layout: {
                    ...symbolBase,
                    "icon-image": ["concat", "count-", ["to-string", ["get", "point_count"]]],
                    "icon-anchor": "center",
                    "icon-offset": [21, -57],
                },
            },
            {
                /* 店铺照片气泡：圆形照片白描边+小尾巴（画进 icon），无图首字 */
                id: "place-bubbles",
                type: "symbol",
                source: "places",
                filter: ["!", ["has", "point_count"]],
                minzoom: 5,
                layout: {
                    ...symbolBase,
                    "icon-image": ["concat", "place-", ["to-string", ["get", "id"]]],
                    "icon-anchor": "bottom",
                    "icon-size": PLACE_ICON_SIZE,
                },
            },
            {
                /* 菜系标签 pill（z≥13 才出）：文字画进 icon，不依赖 glyphs */
                id: "place-labels",
                type: "symbol",
                source: "places",
                filter: ["!", ["has", "point_count"]],
                minzoom: 13,
                layout: {
                    /* 标签参与碰撞检测：挤在一起时自动隐藏，不再糊成一片 */
                    "icon-allow-overlap": false,
                    "icon-ignore-placement": false,
                    "icon-image": ["concat", "label-", ["get", "category"]],
                    "icon-anchor": "bottom",
                    "icon-offset": [0, -62],
                },
            },
            {
                /* 选中态：accent 描边圈 + 放大气泡（filter 随 selectedId 更新） */
                id: "place-selected-ring",
                type: "circle",
                source: "places",
                filter: ["==", ["get", "id"], -1],
                minzoom: 5,
                paint: {
                    "circle-radius": 31,
                    "circle-color": "rgba(0,0,0,0)",
                    "circle-stroke-color": accent,
                    "circle-stroke-width": 2.5,
                    "circle-translate": [0, -46],
                    "circle-translate-anchor": "viewport",
                },
            },
            {
                id: "place-selected",
                type: "symbol",
                source: "places",
                filter: ["==", ["get", "id"], -1],
                minzoom: 5,
                layout: {
                    ...symbolBase,
                    "icon-image": ["concat", "place-", ["to-string", ["get", "id"]]],
                    "icon-anchor": "bottom",
                    "icon-size": 1.32,
                },
            },
        ],
    };
}
/* ---- OpenFreeMap 矢量底图品牌化 ----
   基底：浅色 Liberty（完整街道风）/ 深色 Fiord（蓝灰深色），
   https://tiles.openfreemap.org/styles/{liberty,fiord}，免 key。
   改造：去 natural_earth 栅格晕渲（地球自绘，不叠老贴图）；陆地背景层
   改奶油色并随 zoom 淡入（地球级透明、飞入城市才显形）；全部图层按
   id 分类重着色到脆脆配色（奶油/浅蓝/淡绿/锅巴金/珊瑚橙）；标签
   text-field 统一 name:zh → name → name_en（glyphs 用 OFM 的 Noto
   Sans，含 CJK）；建筑补齐 3D fill-extrusion（Fiord 原本没有）。
   图层 minzoom 抬到地球级以上，地球画面保持纯净。 */
const OFM_STYLE_URL = {
    light: "https://tiles.openfreemap.org/styles/liberty",
    dark: "https://tiles.openfreemap.org/styles/fiord",
};
const ZH_TEXT = [
    "case",
    ["has", "name:zh"],
    ["get", "name:zh"],
    ["has", "name"],
    ["get", "name"],
    ["get", "name_en"],
];
const LIGHT_PALETTE = {
    land: "#f7f2e7", water: "#bfd9ec", waterway: "#a8c8e4",
    park: "#dcebcb", parkOutline: "rgba(140,175,120,0.55)",
    wood: "#cfe3ba", grass: "#d8eac4", wetland: "#cfe0d2", sand: "#f0e3c2",
    ice: "#eef3f6", residential: "#f2ebdb", pitch: "#cfe6bd", track: "#e8dcc4",
    cemetery: "#dde8d2", hospital: "#f6e3da", school: "#f3e7d3",
    aeroway: "#efe8da", runway: "#e3d9c6",
    casing: "#ddd2bd", roadMinor: "#ffffff", roadSecondary: "#fff6e2",
    roadPrimary: "#ffe7bd", roadMotorway: "#f4b183", path: "#d9c9a8",
    rail: "#c4b299", railHatch: "#f7f2e7",
    building: "#ede3d0", buildingOutline: "#ddd0b8", extrusion: "#eadfc9",
    boundary: "#cbb59b",
    label: "#5c5347", labelStrong: "#4e463c", labelWater: "#5f87ab",
    labelPoi: "#857763", halo: "rgba(251,247,238,0.92)",
};
const DARK_PALETTE = {
    land: "#202a38", water: "#16222f", waterway: "#24384d",
    park: "#26382e", parkOutline: "rgba(110,160,125,0.4)",
    wood: "#27392f", grass: "#2a3d31", wetland: "#26363a", sand: "#33302a",
    ice: "#2c3a4a", residential: "#232f3f", pitch: "#2a3d31", track: "#2e3440",
    cemetery: "#27332c", hospital: "#38303a", school: "#33302e",
    aeroway: "#263242", runway: "#2e3c4f",
    casing: "#2c3849", roadMinor: "#3d4c61", roadSecondary: "#43536a",
    roadPrimary: "#5c5138", roadMotorway: "#8a6535", path: "#3a4a5e",
    rail: "#2e3c4f", railHatch: "#54677f",
    building: "#2b3646", buildingOutline: "#36445a", extrusion: "#303d50",
    boundary: "rgba(150,175,205,0.35)",
    label: "#c9d4e2", labelStrong: "#e6edf6", labelWater: "#7fa3c4",
    labelPoi: "#93a5ba", halo: "rgba(20,28,40,0.9)",
};
/** 道路分类着色：按 id 语义（casing/等级/隧道/桥梁/铁路/小径） */
function roadColor(id, p) {
    if (id.includes("rail"))
        return id.includes("hatching") || id.includes("dash") ? p.railHatch : p.rail;
    if (id.includes("path") || id.includes("pedestrian"))
        return p.path;
    if (id.includes("casing"))
        return p.casing;
    if (id.includes("motorway"))
        return p.roadMotorway;
    if (id.includes("trunk") || id.includes("primary") || id.includes("major"))
        return p.roadPrimary;
    if (id.includes("secondary") || id.includes("tertiary"))
        return p.roadSecondary;
    return p.roadMinor;
}
function brandifyLayer(layer, p) {
    const id = layer.id;
    if (id === "natural_earth")
        return null;
    const out = { ...layer, paint: { ...(layer.paint ?? {}) }, layout: { ...(layer.layout ?? {}) } };
    const paint = out.paint;
    const layout = out.layout;
    if (layer.type === "background") {
        /* 陆地底色：地球级透明（自绘海+陆地），飞入城市淡入奶油陆地 */
        out.id = "base-land";
        paint["background-color"] = p.land;
        paint["background-opacity"] = ["interpolate", ["linear"], ["zoom"], 4.2, 0, 6.2, 1];
        return out;
    }
    /* 地球级不画矢量细节：填充/线条 z≥3.8、标签 z≥5 才进场 */
    const floor = layer.type === "symbol" ? 5 : 3.8;
    out.minzoom = Math.max(layer.minzoom ?? 0, floor);
    if (layer.type === "symbol") {
        const isRef = id.includes("shield") || id.includes("_ref") || id.includes("one_way") || id.includes("oneway");
        if (!isRef && layout["text-field"] !== undefined)
            layout["text-field"] = ZH_TEXT;
        if (paint["text-color"] !== undefined || layout["text-field"] !== undefined) {
            paint["text-color"] = id.startsWith("water")
                ? p.labelWater
                : id.startsWith("poi")
                    ? p.labelPoi
                    : id.includes("country") || id.includes("city") || id.includes("capital")
                        ? p.labelStrong
                        : p.label;
            paint["text-halo-color"] = p.halo;
            paint["text-halo-width"] = 1.2;
            paint["text-halo-blur"] = 0.5;
        }
        if (id.startsWith("poi"))
            paint["icon-opacity"] = 0.75;
        return out;
    }
    /* 按图层类型分流：id 子串会误伤（road_service_track 是线、
       railway_service 含 ice），fill 规则只进 fill 层、line 规则只进 line 层 */
    if (layer.type === "fill") {
        if (id === "water")
            paint["fill-color"] = p.water;
        else if (id === "park") {
            paint["fill-color"] = p.park;
            paint["fill-opacity"] = 0.85;
        }
        else if (id.includes("wood"))
            paint["fill-color"] = p.wood;
        else if (id.includes("grass"))
            paint["fill-color"] = p.grass;
        else if (id.includes("wetland"))
            paint["fill-color"] = p.wetland;
        else if (id.includes("sand"))
            paint["fill-color"] = p.sand;
        else if (id.includes("ice") || id.includes("glacier"))
            paint["fill-color"] = p.ice;
        else if (id.includes("residential")) {
            paint["fill-color"] = p.residential;
            paint["fill-opacity"] = 0.7;
        }
        else if (id.includes("pitch"))
            paint["fill-color"] = p.pitch;
        else if (id.includes("track"))
            paint["fill-color"] = p.track;
        else if (id.includes("cemetery"))
            paint["fill-color"] = p.cemetery;
        else if (id.includes("hospital"))
            paint["fill-color"] = p.hospital;
        else if (id.includes("school"))
            paint["fill-color"] = p.school;
        else if (id.startsWith("aeroway"))
            paint["fill-color"] = p.aeroway;
        else if (id === "building") {
            paint["fill-color"] = p.building;
            paint["fill-outline-color"] = p.buildingOutline;
            paint["fill-opacity"] = 1;
            out.minzoom = Math.max(out.minzoom, 12.5);
            out.maxzoom = 14;
        }
        else {
            /* road_area_pattern / pier 等：贴陆地色，不抢眼 */
            paint["fill-color"] = p.land;
            delete paint["fill-pattern"];
        }
    }
    else if (layer.type === "fill-extrusion") {
        paint["fill-extrusion-color"] = p.extrusion;
        paint["fill-extrusion-opacity"] = 0.88;
        out.minzoom = 13.8;
    }
    else if (layer.type === "line") {
        if (id.startsWith("waterway"))
            paint["line-color"] = p.waterway;
        else if (id === "park_outline")
            paint["line-color"] = p.parkOutline;
        else if (id.startsWith("boundary"))
            paint["line-color"] = p.boundary;
        else if (id.startsWith("aeroway"))
            paint["line-color"] = p.runway;
        else {
            paint["line-color"] = roadColor(id, p);
            if (id.startsWith("tunnel_"))
                paint["line-opacity"] = 0.75;
        }
    }
    return out;
}
/** 把矢量底图合并进当前样式：自绘地球层 → 矢量底图 → GL 标记层。
    previous 的 sources（land/graticule/cities/places，含 setData 后的
    最新数据）与投影/sky 原样保留，标记层顺序与 filter 不动。 */
function mergeVectorStyle(previous, next, dark) {
    const p = dark ? DARK_PALETTE : LIGHT_PALETTE;
    const baseLayers = next.layers
        .map((l) => brandifyLayer(l, p))
        .filter((l) => l !== null);
    if (!baseLayers.some((l) => l.id === "building-3d")) {
        /* Fiord 无 3D 建筑：按 Liberty 同款补一层（render_height 拉伸） */
        const idx = baseLayers.findIndex((l) => l.id === "building");
        baseLayers.splice(idx >= 0 ? idx + 1 : baseLayers.length, 0, {
            id: "building-3d",
            type: "fill-extrusion",
            source: "openmaptiles",
            "source-layer": "building",
            minzoom: 13.8,
            filter: ["!", ["has", "hide_3d"]],
            paint: {
                "fill-extrusion-base": ["get", "render_min_height"],
                "fill-extrusion-height": ["get", "render_height"],
                "fill-extrusion-color": p.extrusion,
                "fill-extrusion-opacity": 0.88,
            },
        });
    }
    const prevLayers = (previous?.layers ?? []);
    const globeLayers = prevLayers
        .filter((l) => ["sea", "land-fill", "land-line", "graticule"].includes(l.id))
        .map((l) => {
        /* 矢量陆地淡入后，自绘陆地填充/海岸线同步退场，避免双层海岸 */
        if (l.id === "land-fill") {
            return { ...l, paint: { ...(l.paint ?? {}), "fill-opacity": ["interpolate", ["linear"], ["zoom"], 4.2, 1, 6.2, 0] } };
        }
        if (l.id === "land-line") {
            return { ...l, paint: { ...(l.paint ?? {}), "line-opacity": ["interpolate", ["linear"], ["zoom"], 4.2, 1, 6.2, 0] } };
        }
        return l;
    });
    const markerLayers = prevLayers.filter((l) => !["sea", "land-fill", "land-line", "graticule", "streets"].includes(l.id));
    const baseSources = { ...next.sources };
    delete baseSources["ne2_shaded"];
    const prevSources = (previous?.sources ?? {});
    return {
        ...next,
        projection: previous?.projection,
        sky: previous?.sky,
        sources: {
            ...baseSources,
            land: prevSources["land"],
            graticule: prevSources["graticule"],
            cities: prevSources["cities"],
            places: prevSources["places"],
        },
        layers: [...globeLayers, ...baseLayers, ...markerLayers],
    };
}
/* ---- icon 绘制（canvas → addImage，pixelRatio 2） ---- */
const FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
function makeCanvas(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    return canvas;
}
function loadPhoto(src) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
    });
}
/** 圆形裁剪照片（cover）画进 ctx 的圆内 */
function drawPhotoCircle(ctx, img, cx, cy, r) {
    const scale = Math.max((r * 2) / img.naturalWidth, (r * 2) / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
}
function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}
/** 无图店气泡里的吉祥物猫脸（brand.tsx MascotMark 的 canvas 版）：
    韩系 3D 黏土贴纸风——无描边，径向渐变体积光影 + 柔和高光，
    奶油脸 + 深褐耳 + 浅褐面罩 + 豆豆眼 + ω 嘴 + 长胡须 +
    粉腮红 + 头顶锅巴。 */
function drawMascotFace(ctx, cx, cy, r) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    const u = r / 41; // 以 41 半径为基准缩放
    ctx.translate(cx, cy);
    ctx.scale(u, u);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const radial = (x, y, rad, stops) => {
        const g = ctx.createRadialGradient(x, y, rad * 0.08, x, y, rad);
        for (const [o, c] of stops)
            g.addColorStop(o, c);
        return g;
    };
    // 奶油底（脸本身填满气泡圆）
    ctx.fillStyle = radial(-13, -16, 62, [[0, "#fdf7e9"], [0.52, "#f4e4c4"], [0.84, "#e7cfa3"], [1, "#dbbd8d"]]);
    ctx.fillRect(-42, -42, 84, 84);
    // 耳朵：深褐圆润三角 + 粉内耳，无描边
    for (const dir of [-1, 1]) {
        ctx.fillStyle = radial(dir * 22, -30, 30, [[0, "#96755a"], [0.58, "#7a5a40"], [1, "#5f4430"]]);
        ctx.beginPath();
        ctx.moveTo(dir * 21, -8);
        ctx.quadraticCurveTo(dir * 32, -35, dir * 26, -38.5);
        ctx.quadraticCurveTo(dir * 19, -40, dir * 6.5, -27);
        ctx.quadraticCurveTo(dir * 15, -20, dir * 21, -8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = radial(dir * 21, -26, 18, [[0, "#f6cdbd"], [1, "#e2a58e"]]);
        ctx.beginPath();
        ctx.moveTo(dir * 20.5, -14);
        ctx.quadraticCurveTo(dir * 26.5, -30, dir * 23.5, -32);
        ctx.quadraticCurveTo(dir * 18, -31, dir * 12, -23);
        ctx.quadraticCurveTo(dir * 17, -19.5, dir * 20.5, -14);
        ctx.closePath();
        ctx.fill();
    }
    // 面罩 + 口鼻斑：浅褐黏土色块，靠渐变收边
    ctx.fillStyle = radial(-6, -4, 34, [[0, "#dcbb94"], [0.6, "#c6a276"], [1, "#ab855c"]]);
    ctx.beginPath();
    ctx.ellipse(0, 7.5, 18.5, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = radial(-3.5, 11, 17, [[0, "#fffaf0"], [0.7, "#f7ecd4"], [1, "#ecd9b4"]]);
    ctx.beginPath();
    ctx.ellipse(0, 15, 10, 7.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // 头顶柔和高光
    ctx.save();
    ctx.translate(-14, -19);
    ctx.rotate(-0.32);
    ctx.fillStyle = radial(0, 0, 13, [[0, "rgba(255,255,255,0.55)"], [1, "rgba(255,255,255,0)"]]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // 腮红：粉色晕开
    for (const dir of [-1, 1]) {
        ctx.fillStyle = radial(dir * 24, 11, 7.5, [[0, "rgba(240,160,140,0.75)"], [0.62, "rgba(240,160,140,0.38)"], [1, "rgba(240,160,140,0)"]]);
        ctx.beginPath();
        ctx.ellipse(dir * 24, 11, 7.5, 4.6, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    // 豆豆眼 + ω 嘴
    ctx.fillStyle = "#2e2620";
    for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(dir * 9.5, 4, 3.4, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.strokeStyle = "#2e2620";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-6.2, 11.3);
    ctx.quadraticCurveTo(-3.1, 15.3, 0, 11.8);
    ctx.quadraticCurveTo(3.1, 15.3, 6.2, 11.3);
    ctx.stroke();
    // 长胡须：每侧三根（气泡圆内截断）
    ctx.strokeStyle = "#4a3a2e";
    ctx.lineWidth = 1.8;
    for (const dir of [-1, 1]) {
        for (const [y0, y1] of [[-1.5, -4.5], [3.5, 3.8], [8.5, 11.5]]) {
            ctx.beginPath();
            ctx.moveTo(dir * 23, y0);
            ctx.lineTo(dir * 38, y1);
            ctx.stroke();
        }
    }
    // 头顶锅巴
    ctx.fillStyle = radial(-3, -31, 13, [[0, "#f2cd85"], [0.6, "#e0aa54"], [1, "#c68c36"]]);
    ctx.beginPath();
    ctx.moveTo(-8.5, -23.5);
    ctx.quadraticCurveTo(-7, -30.5, 0, -31);
    ctx.quadraticCurveTo(7, -30.5, 8.5, -23.5);
    ctx.lineTo(5.4, -20.2);
    ctx.lineTo(1.9, -23.2);
    ctx.lineTo(-1.7, -19.9);
    ctx.lineTo(-3.8, -22.7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}
/** 店铺气泡 icon：白描边圆 + 小尾巴 + 阴影，照片或吉祥物猫脸 */
async function bubbleIcon(place, dark) {
    const canvas = makeCanvas(120, 136);
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return null;
    const cx = 60;
    const cy = 60;
    const r = 46;
    ctx.shadowColor = "rgba(45,76,122,0.35)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy + r - 8);
    ctx.lineTo(cx + 11, cy + r - 8);
    ctx.lineTo(cx, 126);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    const img = place.photo ? await loadPhoto(place.photo) : null;
    if (img) {
        drawPhotoCircle(ctx, img, cx, cy, r - 5);
    }
    else {
        drawMascotFace(ctx, cx, cy, r - 5);
    }
    try {
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    catch {
        return null;
    }
}
/** 菜系标签 pill icon（文字内嵌，免 glyphs） */
function labelIcon(text, dark) {
    const measure = makeCanvas(4, 4).getContext("2d");
    if (!measure)
        return null;
    measure.font = `550 22px ${FONT}`;
    const tw = Math.ceil(measure.measureText(text).width);
    const w = tw + 36;
    const h = 44;
    const canvas = makeCanvas(w + 16, h + 16);
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return null;
    ctx.shadowColor = "rgba(45,76,122,0.22)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = dark ? "rgba(36,45,58,0.94)" : "rgba(250,252,255,0.94)";
    roundRect(ctx, 8, 8, w, h, h / 2);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = dark ? "rgba(225,240,255,0.25)" : "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2;
    roundRect(ctx, 8, 8, w, h, h / 2);
    ctx.stroke();
    ctx.fillStyle = dark ? "#c7cfdc" : "#4b5565";
    ctx.font = `550 22px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 8 + w / 2, 8 + h / 2 + 1);
    try {
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    catch {
        return null;
    }
}
/** 聚合数量角标 icon */
function countIcon(count, dark) {
    const text = String(count);
    const measure = makeCanvas(4, 4).getContext("2d");
    if (!measure)
        return null;
    measure.font = `650 24px ${FONT}`;
    const tw = Math.ceil(measure.measureText(text).width);
    const w = Math.max(44, tw + 22);
    const h = 44;
    const canvas = makeCanvas(w + 16, h + 16);
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return null;
    ctx.shadowColor = "rgba(45,76,122,0.3)";
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = dark ? "#b4c9e6" : "#536d91";
    roundRect(ctx, 8, 8, w, h, h / 2);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    roundRect(ctx, 8, 8, w, h, h / 2);
    ctx.stroke();
    ctx.fillStyle = dark ? "#1b2739" : "#ffffff";
    ctx.font = `650 24px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 8 + w / 2, 8 + h / 2 + 1);
    try {
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    catch {
        return null;
    }
}
/** 城市气泡 pill icon：小头像 + 城市名 + 店数角标 */
async function cityIcon(city, dark) {
    const measure = makeCanvas(4, 4).getContext("2d");
    if (!measure)
        return null;
    measure.font = `550 28px ${FONT}`;
    const nameW = Math.ceil(measure.measureText(city.name).width);
    measure.font = `550 24px ${FONT}`;
    const countW = Math.max(48, Math.ceil(measure.measureText(String(city.count)).width) + 20);
    const h = 68;
    const w = 14 + 52 + 14 + nameW + 14 + countW + 12;
    const canvas = makeCanvas(w + 20, h + 20);
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return null;
    const x = 10;
    const y = 10;
    ctx.shadowColor = "rgba(45,76,122,0.28)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = dark ? "rgba(38,51,70,0.88)" : "rgba(248,251,255,0.88)";
    roundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = dark ? "rgba(225,240,255,0.28)" : "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, h / 2);
    ctx.stroke();
    const thumbCx = x + 14 + 26;
    const thumbCy = y + h / 2;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(thumbCx, thumbCy, 26, 0, Math.PI * 2);
    ctx.fill();
    const img = city.photo ? await loadPhoto(city.photo) : null;
    if (img) {
        drawPhotoCircle(ctx, img, thumbCx, thumbCy, 23);
    }
    else {
        ctx.fillStyle = dark ? "#30415b" : "#dce7f5";
        ctx.beginPath();
        ctx.arc(thumbCx, thumbCy, 23, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = dark ? "#c7cfdc" : "#4b5565";
        ctx.font = `550 24px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(city.name.slice(0, 1), thumbCx, thumbCy + 1);
    }
    ctx.fillStyle = dark ? "#edf1f7" : "#232b36";
    ctx.font = `550 28px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const nameX = x + 14 + 52 + 14;
    ctx.fillText(city.name, nameX, thumbCy + 1);
    const badgeX = nameX + nameW + 14;
    const badgeH = 48;
    ctx.fillStyle = dark ? "#b4c9e6" : "#536d91";
    roundRect(ctx, badgeX, thumbCy - badgeH / 2, countW, badgeH, badgeH / 2);
    ctx.fill();
    ctx.fillStyle = dark ? "#1b2739" : "#ffffff";
    ctx.font = `550 24px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(String(city.count), badgeX + countW / 2, thumbCy + 1);
    try {
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    catch {
        return null;
    }
}
export function MapLibreMap({ cities, places, command, selectedId, onPickCity, onSelectPlace, onStageChange, onTilesState, onUnavailable, }) {
    const hostRef = useRef(null);
    const mapRef = useRef(null);
    const loadedRef = useRef(false);
    const propsRef = useRef({ cities, places, selectedId, onPickCity, onSelectPlace, onStageChange, onTilesState, onUnavailable });
    propsRef.current = { cities, places, selectedId, onPickCity, onSelectPlace, onStageChange, onTilesState, onUnavailable };
    const commandRef = useRef(command);
    commandRef.current = command;
    const stageRef = useRef("globe");
    /* 实际生效的投影（构造降级后可能是 mercator） */
    const projectionRef = useRef("globe");
    const runCommandRef = useRef(null);
    const syncRef = useRef(null);
    const clearSpiderRef = useRef(null);
    const clearDrawerRef = useRef(null);
    const ensureIconsRef = useRef(null);
    const applySelectedRef = useRef(null);
    /* 地图搭建（只跑一次）：内联样式单引擎 globe 投影，放大自动融合成街道平面图。
       地球/陆地/标记不依赖任何外部请求；街道瓦片探测成功后才叠加。
       构造降级链（2026-12-24 真机「地图打不开了」：iPhone 内置浏览器里
       new Map() 同步抛错被旧 catch 吞掉、直接进兜底）：globe 失败 →
       mercator 重试（气泡/flyTo 照常，只是全景是平面世界图）→ 再失败关
       antialias / failIfMajorPerformanceCaveat 并放弃 high-performance
       GPU 偏好重试。任一成功就正常进地图；全灭才 onUnavailable，并把
       原始错误打到 console + 附在兜底文案小字里，方便真机截图定位。 */
    useEffect(() => {
        const host = hostRef.current;
        if (!host)
            return;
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
                        style: inlineStyle(dark, propsRef.current.places, propsRef.current.cities, attempt.projection),
                        center: GLOBE_CENTER,
                        zoom: homeZoom(host, attempt.projection),
                        minZoom: attempt.projection === "globe" ? 1 : 0,
                        maxZoom: 18,
                        attributionControl: { compact: true },
                        /* 旋转与倾斜是需要的交互功能（用户 2026-12-24 明确）：
                           双指扭转旋转、双指上下滑倾斜、右键/ctrl 拖动旋转全部
                           保持默认开启，不做任何禁用。漂移感真因是 DOM Marker
                           与底图不同帧，已靠 GL symbol 层根治，不靠锁手势。
                           maxPitch 给到 65°，倾斜看街道有立体感又不至于翻过头。 */
                        bearing: 0,
                        pitch: 0,
                        maxPitch: 65,
                        ...(attempt.canvasContextAttributes
                            ? { canvasContextAttributes: attempt.canvasContextAttributes }
                            : {}),
                    });
                    if (failures.length) {
                        console.warn(`[cuifan-map] 地图以 ${attempt.label} 降级模式启动`);
                    }
                    return { map: instance, projection: attempt.projection };
                }
                catch (err) {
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
        /* 缩放/回地球/定位是 App 层右侧圆形工具按钮（参考截图）；
           署名控件 CSS 挪到左下（避开底部品类筛选条与工具按钮）。 */
        map.keyboard.disable();
        let rafPending = false;
        let disposed = false;
        /* ---- icon 注册：预热当前集合 + styleimagemissing 按需补 ----
           已注册 icon 记录签名（照片 URL/店数），数据变化时 updateImage。 */
        const iconSig = new Map();
        const iconPending = new Set();
        const registerIcon = (id, sig, make) => {
            if (iconPending.has(id) || iconSig.get(id) === sig)
                return;
            iconPending.add(id);
            void make()
                .then((data) => {
                if (disposed || !data)
                    return;
                try {
                    if (map.hasImage(id))
                        map.updateImage(id, data);
                    else
                        map.addImage(id, data, { pixelRatio: 2 });
                    iconSig.set(id, sig);
                }
                catch {
                    /* 样式未就绪时 addImage 可能抛错，styleimagemissing 会再触发 */
                }
            })
                .finally(() => iconPending.delete(id));
        };
        const ensurePlaceIcon = (place) => registerIcon(`place-${place.id}`, place.photo ?? "", () => bubbleIcon(place, dark));
        const ensureCityIcon = (city) => registerIcon(`city-${city.name}`, `${city.count}|${city.photo ?? ""}`, () => cityIcon(city, dark));
        const ensureLabelIcon = (category) => registerIcon(`label-${category}`, category, () => Promise.resolve(labelIcon(category, dark)));
        const ensureCountIcon = (count) => registerIcon(`count-${count}`, String(count), () => Promise.resolve(countIcon(count, dark)));
        /* 预热分批进行，避免 264 张照片同帧解码卡住首屏；聚合代表店与
           当前集合优先，styleimagemissing 兜底任何漏网 icon。 */
        let prewarmTimer;
        const ensureIcons = () => {
            for (const city of propsRef.current.cities)
                ensureCityIcon(city);
            for (const place of propsRef.current.places)
                ensureLabelIcon(place.category || "脆饭");
            const queue = [...propsRef.current.places];
            const step = () => {
                if (disposed)
                    return;
                for (const place of queue.splice(0, 24))
                    ensurePlaceIcon(place);
                if (queue.length)
                    prewarmTimer = setTimeout(step, 60);
            };
            step();
        };
        ensureIconsRef.current = ensureIcons;
        map.on("styleimagemissing", (e) => {
            const id = e.id;
            if (id.startsWith("place-")) {
                const place = propsRef.current.places.find((p) => p.id === Number(id.slice(6)));
                if (place)
                    ensurePlaceIcon(place);
            }
            else if (id.startsWith("city-")) {
                const city = propsRef.current.cities.find((c) => c.name === id.slice(5));
                if (city)
                    ensureCityIcon(city);
            }
            else if (id.startsWith("label-")) {
                ensureLabelIcon(id.slice(6));
            }
            else if (id.startsWith("count-")) {
                ensureCountIcon(Number(id.slice(6)));
            }
        });
        /* 照片气泡元素（仅 spiderfy 扇形展开用 DOM，选中时临时散开） */
        const buildPlaceEl = (place) => {
            const el = document.createElement("button");
            el.type = "button";
            el.className = "cuifan-place-marker is-spider";
            el.setAttribute("aria-label", `查看 ${place.name}`);
            const label = document.createElement("span");
            label.className = "marker-label spider-label";
            label.textContent = place.name;
            const bubble = document.createElement("span");
            bubble.className = "marker-bubble";
            if (place.photo) {
                const img = document.createElement("img");
                img.src = place.photo;
                img.alt = "";
                img.loading = "lazy";
                bubble.appendChild(img);
            }
            else {
                /* 无图店：吉祥物猫脸（3D 黏土贴纸风，与 GL 气泡同一图形） */
                bubble.innerHTML =
                    '<svg viewBox="0 0 96 96" width="46" height="46" aria-hidden="true"><defs><radialGradient id="sp-fur" cx="36%" cy="28%" r="82%"><stop offset="0%" stop-color="#fdf7e9"/><stop offset="52%" stop-color="#f4e4c4"/><stop offset="84%" stop-color="#e7cfa3"/><stop offset="100%" stop-color="#dbbd8d"/></radialGradient><radialGradient id="sp-mask" cx="40%" cy="30%" r="80%"><stop offset="0%" stop-color="#dcbb94"/><stop offset="60%" stop-color="#c6a276"/><stop offset="100%" stop-color="#ab855c"/></radialGradient><radialGradient id="sp-dark" cx="38%" cy="26%" r="82%"><stop offset="0%" stop-color="#96755a"/><stop offset="58%" stop-color="#7a5a40"/><stop offset="100%" stop-color="#5f4430"/></radialGradient><radialGradient id="sp-inner" cx="42%" cy="32%" r="80%"><stop offset="0%" stop-color="#f6cdbd"/><stop offset="100%" stop-color="#e2a58e"/></radialGradient><radialGradient id="sp-blush" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#f0a08c" stop-opacity=".75"/><stop offset="62%" stop-color="#f0a08c" stop-opacity=".38"/><stop offset="100%" stop-color="#f0a08c" stop-opacity="0"/></radialGradient><radialGradient id="sp-muzzle" cx="42%" cy="30%" r="80%"><stop offset="0%" stop-color="#fffaf0"/><stop offset="70%" stop-color="#f7ecd4"/><stop offset="100%" stop-color="#ecd9b4"/></radialGradient><radialGradient id="sp-guoba" cx="38%" cy="26%" r="82%"><stop offset="0%" stop-color="#f2cd85"/><stop offset="60%" stop-color="#e0aa54"/><stop offset="100%" stop-color="#c68c36"/></radialGradient><filter id="sp-soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="1.7"/></filter></defs><rect width="96" height="96" fill="url(#sp-fur)"/><path d="M26 40Q14.5 14 21 10.8Q29 7.8 41 21.5Q31.5 26.5 26 40Z" fill="url(#sp-dark)"/><path d="M70 40Q81.5 14 75 10.8Q67 7.8 55 21.5Q64.5 26.5 70 40Z" fill="url(#sp-dark)"/><path d="M26.8 33.5Q20.5 18.5 24 16.3Q28.5 14.5 35 22.5Q30 27 26.8 33.5Z" fill="url(#sp-inner)"/><path d="M69.2 33.5Q75.5 18.5 72 16.3Q67.5 14.5 61 22.5Q66 27 69.2 33.5Z" fill="url(#sp-inner)"/><path d="M48 19C64.5 19 79.5 31 79.5 47.5C79.5 63 65.5 75.5 48 75.5C30.5 75.5 16.5 63 16.5 47.5C16.5 31 31.5 19 48 19Z" fill="url(#sp-fur)"/><path d="M48 37.5C58.5 37.5 66.5 45 66.5 54.5C66.5 64 58.5 71.5 48 71.5C37.5 71.5 29.5 64 29.5 54.5C29.5 45 37.5 37.5 48 37.5Z" fill="url(#sp-mask)"/><ellipse cx="48" cy="62" rx="10.5" ry="7.6" fill="url(#sp-muzzle)"/><ellipse cx="33.5" cy="29.5" rx="12" ry="6" fill="#ffffff" opacity=".55" filter="url(#sp-soft)" transform="rotate(-18 33.5 29.5)"/><ellipse cx="24" cy="58" rx="7" ry="4.4" fill="url(#sp-blush)"/><ellipse cx="72" cy="58" rx="7" ry="4.4" fill="url(#sp-blush)"/><circle cx="38.5" cy="51" r="3.4" fill="#2e2620"/><circle cx="57.5" cy="51" r="3.4" fill="#2e2620"/><path d="M41.8 58.3Q44.9 62.3 48 58.8Q51.1 62.3 54.2 58.3" fill="none" stroke="#2e2620" stroke-width="2.2" stroke-linecap="round"/><g stroke="#4a3a2e" stroke-width="1.9" stroke-linecap="round"><path d="M22 51L10.5 48"/><path d="M22.5 57.5L11.5 59.5"/><path d="M74 51L85.5 48"/><path d="M73.5 57.5L84.5 59.5"/></g><path d="M39.5 23.5Q41 16.5 48 16Q55 16.5 56.5 23.5L53.4 26.8L49.9 23.8L46.3 27.1L44.2 24.3Z" fill="url(#sp-guoba)"/></svg>';
            }
            el.append(label, bubble);
            el.addEventListener("click", (e) => {
                e.stopPropagation();
                const rect = bubble.getBoundingClientRect();
                selectPlace(place, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
            });
            return el;
        };
        const selectPlace = (place, origin) => {
            propsRef.current.onSelectPlace(place.id, origin);
            /* 把气泡移到信息卡上方并略放大，避免被底部面板盖住；
               保留用户当前的旋转/倾斜，不强制回正北 */
            map.easeTo({
                center: [place.lng, place.lat],
                zoom: Math.max(map.getZoom(), 13.8),
                offset: [0, window.innerWidth < 640 ? -180 : -70],
                duration: reducedMotion() ? 0 : 620,
                easing: EASE,
            });
        };
        /* spiderfy：最大缩放仍重叠的一簇，扇形散开成可点气泡（带连线回中心），
           点地图空白/大幅缩放/换城市时收起 */
        let spiderItems = [];
        let spiderCenter = null;
        let spiderZoom = 0;
        let spiderSettlingUntil = 0;
        const spiderLayer = document.createElement("div");
        spiderLayer.className = "spider-layer";
        map.getContainer().appendChild(spiderLayer);
        const syncSpider = () => {
            if (!spiderItems.length || !spiderCenter)
                return;
            const pt = map.project(spiderCenter);
            for (const item of spiderItems) {
                item.el.style.transform = `translate(${pt.x + item.dx}px, ${pt.y + item.dy}px) translate(-50%, -50%)`;
            }
        };
        const clearSpider = () => {
            clearDrawerRef.current?.();
            spiderItems = [];
            spiderCenter = null;
            spiderLayer.replaceChildren();
        };
        clearSpiderRef.current = clearSpider;
        const spiderfy = (places, center) => {
            clearSpider();
            spiderZoom = map.getZoom();
            spiderCenter = center;
            const dot = document.createElement("div");
            dot.className = "spider-center";
            spiderLayer.appendChild(dot);
            spiderItems.push({ el: dot, dx: 0, dy: 0 });
            const ring1 = places.slice(0, 12);
            const ring2 = [];
            const placeRing = (ring, radius, phase) => {
                ring.forEach((place, i) => {
                    const angle = phase + (i / Math.max(ring.length, 1)) * Math.PI * 2 - Math.PI / 2;
                    const dx = Math.cos(angle) * radius;
                    const dy = Math.sin(angle) * radius;
                    const el = buildPlaceEl(place);
                    const leg = document.createElement("span");
                    leg.className = "spider-leg";
                    leg.style.width = `${radius}px`;
                    leg.style.transform = `rotate(${Math.atan2(-dy, -dx)}rad)`;
                    el.appendChild(leg);
                    spiderLayer.appendChild(el);
                    spiderItems.push({ el, dx, dy });
                });
            };
            placeRing(ring1, ring1.length <= 6 ? 56 : 88, 0);
            if (ring2.length)
                placeRing(ring2, 124, Math.PI / Math.max(ring2.length, 1));
            syncSpider();
        };
        /* 底部抽屉：街道级仍挤成一簇且 >12 家时，列表选店，
           不再扇形展开几十个气泡糊满屏。 */
        const drawer = document.createElement("div");
        drawer.className = "cluster-drawer";
        drawer.hidden = true;
        map.getContainer().appendChild(drawer);
        const closeDrawer = () => { drawer.hidden = true; drawer.replaceChildren(); };
        clearDrawerRef.current = closeDrawer;
        const openDrawer = (places) => {
            closeDrawer();
            const head = document.createElement("div");
            head.className = "cluster-drawer-head";
            head.innerHTML = `<span>这一带 ${places.length} 家</span>`;
            const close = document.createElement("button");
            close.type = "button"; close.textContent = "关闭"; close.className = "cluster-drawer-close";
            close.addEventListener("click", closeDrawer);
            head.appendChild(close);
            drawer.appendChild(head);
            const list = document.createElement("div");
            list.className = "cluster-drawer-list";
            for (const place of places) {
                const row = document.createElement("button");
                row.type = "button"; row.className = "cluster-drawer-row";
                row.innerHTML = place.photo
                    ? `<img src="${place.photo}" alt="" loading="lazy"><span><b></b><small></small></span>`
                    : `<span class="cluster-drawer-cat">🐱</span><span><b></b><small></small></span>`;
                row.querySelector("b").textContent = place.name;
                row.querySelector("small").textContent = [place.category, place.area].filter(Boolean).join(" · ");
                row.addEventListener("click", () => { closeDrawer(); selectPlace(place); });
                list.appendChild(row);
            }
            drawer.appendChild(list);
            drawer.hidden = false;
        };
        /* 聚合展开：≤12 家且范围小/已街道级 → spiderfy 扇形；
           >12 家 → 先飞深一级重聚合，街道级仍 >12 → 底部抽屉列表。
           保留当前 bearing/pitch，不打断旋转/倾斜视角。 */
        let expandingUntil = 0;
        const expandCluster = async (clusterId, coords) => {
            if (Date.now() < expandingUntil)
                return;
            expandingUntil = Date.now() + 900;
            const source = map.getSource("places");
            if (!source)
                return;
            try {
                const leaves = await source.getClusterLeaves(clusterId, 80, 0);
                const placeById = new Map(propsRef.current.places.map((pl) => [pl.id, pl]));
                const leafPlaces = leaves
                    .map((leaf) => placeById.get(Number(leaf.properties?.id)))
                    .filter((pl) => Boolean(pl));
                if (leafPlaces.length <= 1)
                    return;
                const bounds = new maplibregl.LngLatBounds();
                for (const pl of leafPlaces)
                    bounds.extend([pl.lng, pl.lat]);
                const padding = { top: 240, bottom: 210, left: 64, right: 64 };
                const cam = map.cameraForBounds(bounds, { padding, maxZoom: 16.4 });
                const targetZoom = cam?.zoom ?? 16.4;
                /* 不少店只有区中心坐标、多家同点：框选再近也叠在一起，
                   这种聚合一次点击直接扇形展开全部子标记 */
                const uniqueCoords = new Set(leafPlaces.map((pl) => `${pl.lng.toFixed(4)},${pl.lat.toFixed(4)}`)).size;
                const dupCount = leafPlaces.length - uniqueCoords;
                const crowded = map.getZoom() >= 15 ||
                    targetZoom >= 15.2 ||
                    (leafPlaces.length <= 24 && targetZoom >= 14.4) ||
                    (dupCount >= 6 && dupCount / leafPlaces.length >= 0.35);
                if (crowded && leafPlaces.length > 12) {
                    if (map.getZoom() < 15.4) {
                        /* 飞深重聚合：放大后簇自然拆小 */
                        clearSpider();
                        map.easeTo({
                            center: coords,
                            zoom: Math.min(16.2, Math.max(map.getZoom() + 1.8, targetZoom)),
                            duration: reducedMotion() ? 0 : 880,
                            easing: EASE,
                            essential: true,
                        });
                    } else {
                        openDrawer(leafPlaces);
                    }
                    return;
                }
                if (crowded) {
                    spiderfy(leafPlaces, coords);
                    spiderSettlingUntil = Date.now() + 1100;
                    const spiderTargetZoom = Math.min(15.2, Math.max(map.getZoom(), Math.min(15.2, targetZoom), 13.6));
                    map.easeTo({
                        center: coords,
                        zoom: spiderTargetZoom,
                        offset: [0, -40],
                        duration: reducedMotion() ? 0 : 820,
                        easing: EASE,
                    });
                    spiderZoom = spiderTargetZoom;
                    return;
                }
                clearSpider();
                /* cameraForBounds 已按 padding 算好中心+层级；globe 投影下
                   fitBounds 落点会偏，改 easeTo 到同一相机位，框选效果等价 */
                map.easeTo({
                    center: cam?.center ?? bounds.getCenter(),
                    zoom: targetZoom,
                    duration: reducedMotion() ? 0 : 980,
                    easing: EASE,
                    essential: true,
                });
            }
            catch {
                const z = await source.getClusterExpansionZoom(clusterId).catch(() => 15);
                map.easeTo({
                    center: coords,
                    zoom: Math.min(z + 1.2, 16.4),
                    duration: reducedMotion() ? 0 : 820,
                    easing: EASE,
                });
            }
        };
        const syncStage = () => {
            const stage = map.getZoom() < 4.8 ? "globe" : "city";
            if (stage !== stageRef.current) {
                stageRef.current = stage;
                propsRef.current.onStageChange(stage);
            }
        };
        /* 标记全在 GL 层，手势中无需任何 JS 同步；这里只跟 spiderfy 覆盖层
           （project 定位）和 stage 判定。spiderfy 后大幅缩放则收起扇形。 */
        const scheduleSync = () => {
            if (rafPending)
                return;
            rafPending = true;
            requestAnimationFrame(() => {
                rafPending = false;
                if (disposed)
                    return;
                if (spiderItems.length &&
                    Date.now() > spiderSettlingUntil &&
                    Math.abs(map.getZoom() - spiderZoom) > 1.4) {
                    clearSpider();
                }
                syncSpider();
                syncStage();
            });
        };
        syncRef.current = scheduleSync;
        /* 街道瓦片：并行探测（验内容，报错瓦片判失败）、按优先级选第一个
           真街道源；运行中连续失败自动换源并重新探测其余源；全部不可达
           只报状态，陆地骨架 + GL 标记继续工作。 */
        const providers = tileProviders();
        let activeProvider = null;
        let tileErrors = 0;
        let switching = false;
        const reachable = new Map();
        const applyStreets = (provider) => {
            if (disposed || !loadedRef.current)
                return;
            if (map.getLayer("streets"))
                map.removeLayer("streets");
            if (map.getSource("streets"))
                map.removeSource("streets");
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
                map.addLayer({
                    id: "streets",
                    type: "raster",
                    source: "streets",
                    minzoom: 4,
                    paint: {
                        /* 地球级完全透明，飞入城市才淡入；GL 标记层在瓦片之上，
                           瓦片永远盖不住它们 */
                        "raster-opacity": ["interpolate", ["linear"], ["zoom"], 4.5, 0, 6.5, 1],
                        "raster-fade-duration": 300,
                        /* OSM 标准图偏艳：浅色降饱和贴合冷白低饱和，深色再压暗 */
                        "raster-saturation": dark ? -0.7 : -0.45,
                        "raster-brightness-max": dark ? 0.72 : 0.98,
                        "raster-contrast": dark ? 0.05 : 0,
                    },
                }, "city-bubbles");
                /* 街道图进来后陆地填充退场，避免盖住街道 */
                map.setPaintProperty("land-fill", "fill-opacity", [
                    "interpolate", ["linear"], ["zoom"], 5, 1, 7.5, 0.06,
                ]);
                map.setPaintProperty("land-line", "line-opacity", [
                    "interpolate", ["linear"], ["zoom"], 5, 1, 8, 0.2,
                ]);
                propsRef.current.onTilesState("ready");
            }
            else {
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
           回到陆地骨架 + GL 标记。 */
        const switchProvider = async () => {
            if (switching || disposed)
                return;
            switching = true;
            try {
                const failedId = activeProvider?.id;
                if (failedId)
                    reachable.set(failedId, false);
                if (providers.some((p) => reachable.get(p.id) && p.id !== failedId)) {
                    pickProvider();
                    return;
                }
                await Promise.all(providers
                    .filter((p) => p.id !== failedId)
                    .map(async (p) => {
                    reachable.set(p.id, await probeTile(probeUrl(p.tiles[0])));
                }));
                if (!disposed)
                    pickProvider();
            }
            finally {
                switching = false;
            }
        };
        const applySelected = (id) => {
            if (!loadedRef.current)
                return;
            const filter = ["==", ["get", "id"], id ?? -1];
            if (map.getLayer("place-selected"))
                map.setFilter("place-selected", filter);
            if (map.getLayer("place-selected-ring"))
                map.setFilter("place-selected-ring", filter);
        };
        applySelectedRef.current = applySelected;
        /* 栅格探测只在矢量底图失败时启动，避免与矢量瓦片抢带宽 */
        let rasterStarted = false;
        const startRasterProbes = () => {
            if (rasterStarted) {
                if (reachable.size === providers.length)
                    pickProvider();
                return;
            }
            rasterStarted = true;
            void Promise.all(providers.map(async (p) => {
                reachable.set(p.id, await probeTile(probeUrl(p.tiles[0])));
            })).then(() => {
                if (!disposed && loadedRef.current)
                    pickProvider();
            });
        };
        /* 矢量底图：load 后异步拉样式 JSON（地球/标记不等待它），品牌化
           合并后 setStyle(diff:false 全量换样式，相机/投影/标记数据保留；
           addImage 的 icon 会被清，styledata 后清签名缓存重新注册）。
           拉不到/格式不对/瓦片连续失败 → 回退内联样式 + 栅格探测。 */
        let vectorActive = false;
        let vectorErrors = 0;
        let fallingBack = false;
        const afterStyleSwap = () => {
            iconSig.clear();
            ensureIcons();
            applySelected(propsRef.current.selectedId);
            scheduleSync();
        };
        const fallbackToRaster = () => {
            if (disposed || fallingBack)
                return;
            fallingBack = true;
            vectorActive = false;
            map.once("styledata", () => {
                if (disposed)
                    return;
                afterStyleSwap();
                startRasterProbes();
            });
            map.setStyle(inlineStyle(dark, propsRef.current.places, propsRef.current.cities, projection), { diff: false });
        };
        const applyVectorStyle = async () => {
            try {
                const res = await fetch(dark ? OFM_STYLE_URL.dark : OFM_STYLE_URL.light, {
                    signal: AbortSignal.timeout(8000),
                });
                if (!res.ok)
                    throw new Error(`style ${res.status}`);
                const raw = (await res.json());
                if (!raw || !Array.isArray(raw.layers) || !raw.sources || !raw.glyphs) {
                    throw new Error("style shape");
                }
                if (disposed)
                    return;
                map.once("styledata", () => {
                    if (disposed)
                        return;
                    vectorActive = true;
                    vectorErrors = 0;
                    afterStyleSwap();
                    propsRef.current.onTilesState("ready");
                });
                map.setStyle(raw, {
                    diff: false,
                    transformStyle: (previous, next) => mergeVectorStyle(previous, next, dark),
                });
            }
            catch (err) {
                console.warn("[cuifan-map] 矢量底图加载失败，回退栅格瓦片", err);
                if (!disposed)
                    startRasterProbes();
            }
        };
        map.on("load", () => {
            loadedRef.current = true;
            /* mercator 降级时不要再切回 globe（那正是构造失败的路径） */
            if (projection === "globe") {
                /* 不要 setProjection({type:"globe"})：那会把融合段重置回默认
                   z11→12，城市级捏合又漂移。样式里已声明提前融合的表达式。 */
                try {
                    map.setSky({
                        "sky-color": dark ? "#16222f" : "#cfe0ef",
                        "horizon-color": dark ? "#22344a" : "#e8f1f8",
                        "fog-color": dark ? "#16222f" : "#d9e7f3",
                        "atmosphere-blend": 0.55,
                    });
                }
                catch {
                    /* 不支持 sky 时忽略，背景层即海色 */
                }
            }
            ensureIcons();
            applySelected(propsRef.current.selectedId);
            /* 矢量底图异步合并进来，不阻塞地球与飞行命令 */
            void applyVectorStyle();
            runCommand(commandRef.current, true);
            scheduleSync();
        });
        map.on("error", (e) => {
            /* 矢量瓦片连续失败 → 回退栅格；栅格连续失败 → 换源。
               其余错误（glyphs/sprite 个别失败）不影响自绘地球与标记 */
            const sourceId = e.sourceId;
            if (sourceId === "openmaptiles" && vectorActive && !fallingBack) {
                vectorErrors += 1;
                if (vectorErrors >= 14)
                    fallbackToRaster();
            }
            if (sourceId === "streets" && activeProvider && !switching) {
                tileErrors += 1;
                if (tileErrors >= 14)
                    void switchProvider();
            }
        });
        map.on("move", scheduleSync);
        map.on("zoom", scheduleSync);
        map.on("moveend", scheduleSync);
        /* 点击命中 GL 标记层：店铺 > 聚合 > 城市，空白处收起信息卡/spiderfy。
           queryRenderedFeatures 按渲染顺序返回，逐层查保证优先级。 */
        const CLICK_LAYERS = ["place-selected", "place-bubbles", "clusters", "cluster-counts", "city-bubbles"];
        map.on("click", (e) => {
            for (const layerId of CLICK_LAYERS) {
                if (!map.getLayer(layerId))
                    continue;
                const hits = map.queryRenderedFeatures(e.point, { layers: [layerId] });
                const hit = hits[0];
                if (!hit || hit.geometry.type !== "Point")
                    continue;
                const coords = hit.geometry.coordinates;
                if (layerId === "place-bubbles" || layerId === "place-selected") {
                    const place = propsRef.current.places.find((p) => p.id === Number(hit.properties?.id));
                    if (!place)
                        continue;
                    const pt = map.project([place.lng, place.lat]);
                    /* 气泡中心在锚点上方约 38px（icon-size 1 时），morph 起点对准气泡 */
                    selectPlace(place, { x: pt.x, y: pt.y - 38 });
                    return;
                }
                if (layerId === "clusters" || layerId === "cluster-counts") {
                    void expandCluster(Number(hit.properties?.cluster_id), coords);
                    return;
                }
                if (layerId === "city-bubbles") {
                    propsRef.current.onPickCity(String(hit.properties?.name ?? ""));
                    return;
                }
            }
            clearSpider();
            propsRef.current.onSelectPlace(null);
        });
        /* 桌面端悬停标记显示手型 */
        for (const layerId of CLICK_LAYERS) {
            map.on("mouseenter", layerId, () => {
                map.getCanvas().style.cursor = "pointer";
            });
            map.on("mouseleave", layerId, () => {
                map.getCanvas().style.cursor = "";
            });
        }
        const ro = new ResizeObserver(() => map.resize());
        ro.observe(host);
        let userMarker = null;
        function runCommand(cmd, initial = false) {
            const reduce = reducedMotion();
            if (cmd.kind === "globe" || cmd.kind === "city" || cmd.kind === "place")
                clearSpider();
            if (cmd.kind === "zoom") {
                if (cmd.delta > 0)
                    map.zoomIn({ duration: reduce ? 0 : 380, easing: EASE });
                else
                    map.zoomOut({ duration: reduce ? 0 : 380, easing: EASE });
                return;
            }
            if (cmd.kind === "user") {
                if (!userMarker) {
                    const dot = document.createElement("div");
                    dot.className = "cuifan-user-dot";
                    dot.setAttribute("aria-label", "你的位置");
                    userMarker = new maplibregl.Marker({ element: dot, anchor: "center" });
                }
                userMarker.setLngLat([cmd.lng, cmd.lat]).addTo(map);
                map.flyTo({
                    center: [cmd.lng, cmd.lat],
                    zoom: Math.max(map.getZoom(), 12.5),
                    duration: reduce ? 0 : 1500,
                    easing: EASE,
                    essential: true,
                });
                return;
            }
            if (cmd.kind === "globe") {
                /* 回地球是「回家」动作：顺带把旋转/倾斜复位正北俯视 */
                const opts = {
                    center: GLOBE_CENTER,
                    zoom: homeZoom(host, projection),
                    bearing: 0,
                    pitch: 0,
                };
                if (reduce || initial)
                    map.jumpTo(opts);
                else
                    map.flyTo({ ...opts, duration: 1800, essential: true, curve: 1.25, easing: EASE });
                return;
            }
            if (cmd.kind === "place") {
                const opts = {
                    center: [cmd.place.lng, cmd.place.lat],
                    zoom: 15.5,
                    bearing: 0,
                    pitch: 0,
                    offset: [0, window.innerWidth < 640 ? -180 : -70],
                };
                if (reduce)
                    map.jumpTo(opts);
                else
                    map.flyTo({ ...opts, duration: 2000, essential: true, curve: 1.25, easing: EASE });
                return;
            }
            const pts = cmd.places;
            if (!pts.length)
                return;
            const bounds = new maplibregl.LngLatBounds();
            for (const p of pts)
                bounds.extend([p.lng, p.lat]);
            /* 城市气泡点一次直达：fitBounds 全城店铺（小城可到街道级），
               一次飞行到位，不再逐级放大；进城复位正北俯视 */
            map.fitBounds(bounds, {
                bearing: 0,
                pitch: 0,
                padding: { top: 215, bottom: 170, left: 52, right: 52 },
                maxZoom: 14.6,
                duration: reduce ? 0 : 1750,
                essential: true,
                curve: 1.25,
                easing: EASE,
            });
        }
        runCommandRef.current = runCommand;
        return () => {
            disposed = true;
            if (prewarmTimer)
                clearTimeout(prewarmTimer);
            ro.disconnect();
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
        if (loadedRef.current)
            runCommandRef.current?.(command);
    }, [command]);
    /* 城市集合变化 → 更新 cities 源 + 气泡 icon（店数/头像变了重绘） */
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !loadedRef.current)
            return;
        const source = map.getSource("cities");
        if (source)
            source.setData(citiesGeoJson(cities));
        ensureIconsRef.current?.();
    }, [cities]);
    /* 店铺集合变化（筛选/搜索/城市）→ 更新聚合源 + 预热 icon。
       数据刷新只换数组引用、id 集合没变时不重建（否则 spiderfy 会被误清）。 */
    const placesKeyRef = useRef("");
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !loadedRef.current)
            return;
        const key = places.map((pl) => pl.id).join(",");
        if (key === placesKeyRef.current)
            return;
        placesKeyRef.current = key;
        clearSpiderRef.current?.();
        const source = map.getSource("places");
        if (source)
            source.setData(placesGeoJson(places));
        ensureIconsRef.current?.();
    }, [places]);
    /* 选中态（GL 层 filter） */
    useEffect(() => {
        applySelectedRef.current?.(selectedId);
    }, [selectedId]);
    /* 内联定位而非 Tailwind 类：maplibre-gl.css 的 .maplibregl-map{position:relative}
       是无层 CSS，会胜过 Tailwind @layer utilities 里的 .absolute，导致容器高度塌成 0、
       overflow:hidden 把地球/气泡/控件全裁掉（2026-12-24「地图未显示」真根因）。 */
    return (<div ref={hostRef} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} aria-label="脆饭地图：地球与城市街道图" role="application"/>);
}
