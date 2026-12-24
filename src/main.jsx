/* 脆饭地图公开只读版：列表 tab 罗列卡片，地图 tab 整页全屏地图自主探索，
   两者彻底分割——地图上点中店铺才显示信息面板，不再堆一份卡片列表。
   soft glass 卡片（右侧方图 / 无图小方块）、mention hearts、等宽图标动作行、
   吸顶毛玻璃筛选（搜索 pill + 城市 pill 页签 + 菜系/排序下拉）、
   照片分片按需懒加载、描述截断检测展开、24 家分页加载更多。
   数据：data.json（264 家，含推荐人 @username + 原文）；照片：photo-index.json
   + photos-*.json 分片（171 张），构建版由 scripts/build.py 转独立文件。
   地图：MapLibre 地球单引擎（内联陆地自绘 + 免 key OSM 瓦片多源回退），
   见 MapLibreMap.jsx。无删除按钮、无写入接口。 */
import React, { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { Icon, IconDefs } from "./icons.jsx";
import { RestaurantLinks } from "./links.jsx";
import {
  CAKE,
  CITY_ORDER,
  areaLabel,
  category,
  coords,
  directPhoto,
  downloadRows,
  getJSON,
  motion,
  norm,
  normalizeRows,
  restaurantKey,
  shard,
} from "./data.js";
import "./styles.css";

const MapLibreMap = lazy(() =>
  import("./MapLibreMap.jsx").then((m) => ({ default: m.MapLibreMap })),
);

/** Threads 帖子式推荐人：@username + 本人原文，逐字呈现，不改写不总结。
    原文长时折叠；超过 2 条先收起。text 为空只显示 @username。 */
function RecommenderQuotes({ recommenders, compact = false }) {
  const [showAll, setShowAll] = useState(false);
  const [expandedTexts, setExpandedTexts] = useState(new Set());
  if (!recommenders.length) return null;
  const limit = compact ? 1 : 2;
  const visible = showAll ? recommenders : recommenders.slice(0, limit);
  const toggleText = (i) =>
    setExpandedTexts((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <div className={compact ? "mt-2.5" : ""}>
      <ul className="space-y-3">
        {visible.map((rec, i) => {
          const longText = rec.text.length > (compact ? 90 : 140);
          const textExpanded = expandedTexts.has(i);
          const initial = (rec.name || rec.username).slice(0, 1).toUpperCase();
          return (
            <li key={`${rec.username}-${i}`} className="flex gap-2.5">
              <span
                aria-hidden
                className="rec-avatar flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-medium"
              >
                {initial}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm leading-snug">
                  {rec.source ? (
                    <a
                      href={rec.source}
                      target="_blank"
                      rel="noopener"
                      aria-label={`在 Threads 查看 @${rec.username} 的推荐原文`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      @{rec.username}
                    </a>
                  ) : (
                    <span className="font-medium">@{rec.username}</span>
                  )}
                  {rec.name && rec.name !== rec.username && (
                    <span className="min-w-0 truncate text-xs text-[var(--dim)]">{rec.name}</span>
                  )}
                  {rec.via === "comment" && <span className="text-xs text-[var(--dim)]">评论推荐</span>}
                  {rec.likes > 0 && (
                    <span className="text-xs tabular-nums text-[var(--dim)]" aria-label={`${rec.likes} 个赞`}>
                      <span aria-hidden>♥</span> {rec.likes}
                    </span>
                  )}
                </p>
                {rec.text && (
                  <>
                    <p
                      className={`mt-0.5 whitespace-pre-wrap break-words text-sm leading-[1.65] [text-wrap:pretty] ${
                        longText && !textExpanded ? (compact ? "line-clamp-3" : "line-clamp-4") : ""
                      }`}
                    >
                      {rec.text}
                    </p>
                    {longText && (
                      <button
                        type="button"
                        aria-expanded={textExpanded}
                        aria-label={`${textExpanded ? "收起" : "展开"} @${rec.username} 的推荐原文`}
                        onClick={() => toggleText(i)}
                        className="pressable -ml-2 px-2 text-xs text-[var(--accent)] underline-offset-4 hover:underline"
                      >
                        {textExpanded ? "收起" : "展开原文"}
                      </button>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {recommenders.length > limit && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          className="pressable -ml-2 mt-1 px-2 text-xs text-[var(--accent)] underline-offset-4 hover:underline"
        >
          {showAll ? "收起推荐" : `还有 ${recommenders.length - limit} 条推荐`}
        </button>
      )}
    </div>
  );
}

/** 卡片：右侧方图（无图收窄为首字小方块）、mention hearts、描述截断检测、
    照片分片进入视口附近才加载。 */
function RestaurantCard({ r, city, selected, onFocus, photoIndex, photoMap }) {
  const key = restaurantKey(r);
  const direct = directPhoto(r);
  const entry = photoIndex[key];
  const [shardPhoto, setShardPhoto] = useState(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const photoRef = useRef(null);
  const descRef = useRef(null);
  const src = failed ? null : direct || photoMap[key] || shardPhoto;
  const hasPhoto = !failed && Boolean(src || entry);
  const mappable = coords(r);

  useEffect(() => {
    setFailed(false);
    setShardPhoto(null);
    if (direct || photoMap[key] || !entry) return;
    let live = true;
    let observer;
    const load = () => {
      observer?.disconnect();
      shard(entry)
        .then((data) => {
          if (!live) return;
          if (typeof data[key] === "string") setShardPhoto(data[key]);
          else setFailed(true);
        })
        .catch(() => {
          if (live) setFailed(true);
        });
    };
    if ("IntersectionObserver" in window && photoRef.current) {
      observer = new IntersectionObserver(
        (items) => {
          if (items.some((x) => x.isIntersecting)) load();
        },
        { rootMargin: "240px" },
      );
      observer.observe(photoRef.current);
    } else {
      load();
    }
    return () => {
      live = false;
      observer?.disconnect();
    };
    // photoMap 只作缓存命中判断，不作为重跑依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, entry, direct]);

  useEffect(() => {
    const el = descRef.current;
    if (!el || open) return;
    const check = () => setTruncated(el.scrollHeight > el.clientHeight + 1);
    check();
    const obs = new ResizeObserver(check);
    obs.observe(el);
    return () => obs.disconnect();
  }, [open, r.description, hasPhoto]);

  const meta = [
    city === "全部" || city === "脆糕" ? r.city : null,
    areaLabel(r.area) || "区域未确认",
    category(r.cuisine),
  ].filter(Boolean);

  return (
    <article className={`card food-card${hasPhoto ? "" : " no-photo"}${selected ? " is-selected" : ""}`}>
      <button
        ref={photoRef}
        type="button"
        className="ph"
        aria-label={`${mappable ? "在地图上查看" : "位置未确认"} ${r.name}`}
        disabled={!mappable}
        onClick={() => onFocus(r)}
      >
        {src ? (
          <img src={src} alt={`${r.name} 实拍`} loading="lazy" decoding="async" onError={() => setFailed(true)} />
        ) : (
          <>
            <span className="ini serif">{r.name.slice(0, 1)}</span>
            <span className="cu">{category(r.cuisine)}</span>
          </>
        )}
      </button>
      <div className="card-main">
        <h2>{r.name}</h2>
        <div className="card-meta">
          <p className="meta">
            {meta.map((v, j) => (
              <span key={j}>{v}</span>
            ))}
          </p>
          <span className="mentions" title="已核对的提及；并非点赞数">
            <Icon name="heart" />
            <span>提及</span>
            <strong>{r.mentions}</strong>
            <span>次</span>
          </span>
        </div>
        {r.signature && (
          <p className="sig">
            <span>招牌</span>
            {r.signature}
          </p>
        )}
      </div>
      <div className="detail">
        {r.recommenders.length > 0 ? (
          <RecommenderQuotes recommenders={r.recommenders} />
        ) : (
          r.description && (
            <>
              <p ref={descRef} className={`desc${open ? " open" : ""}`}>
                {r.description}
              </p>
              {(open || truncated) && (
                <button
                  type="button"
                  className="more"
                  aria-expanded={open}
                  aria-label={`${open ? "收起" : "展开"} ${r.name} 的介绍`}
                  onClick={() => setOpen((x) => !x)}
                >
                  <span>{open ? "收起" : "展开"}</span>
                  <Icon name="chevron-down" />
                </button>
              )}
            </>
          )
        )}
      </div>
      <RestaurantLinks restaurant={r} />
    </article>
  );
}

/** 筛选：搜索 pill（中文输入法 composing 处理）+ 城市 pill 页签
    （全部 / 脆糕 / 各城，带计数，选中自动滚入）+ 菜系/排序下拉。
    overlay 变体用于地图 tab 浮层（透明底、玻璃 pill）；trailing 放在搜索行右侧
    （地图 tab 的列表/地图分段控件）。 */
function Filters({
  all,
  city,
  setCity,
  cuisine,
  setCuisine,
  options,
  sort,
  setSort,
  query,
  setQuery,
  overlay = false,
  trailing,
}) {
  const nav = useRef(null);
  const composing = useRef(false);
  const [input, setInput] = useState(query);
  useEffect(() => {
    if (!composing.current) setInput(query);
  }, [query]);
  const counts = useMemo(() => {
    const o = new Map();
    for (const r of all) o.set(r.city, (o.get(r.city) ?? 0) + 1);
    return o;
  }, [all]);
  const cake = all.filter((r) => category(r.cuisine) === CAKE).length;
  const tabs = [
    "全部",
    "脆糕",
    ...CITY_ORDER.filter((c) => counts.has(c)),
    ...[...counts.keys()].filter((c) => !CITY_ORDER.includes(c)),
  ];
  useEffect(() => {
    const n = nav.current;
    const a = n?.querySelector('[aria-pressed="true"]');
    if (n && a && a.getBoundingClientRect().right > n.getBoundingClientRect().right) {
      n.scrollLeft += a.getBoundingClientRect().right - n.getBoundingClientRect().right + 12;
    }
  }, [all.length, city]);
  const hiddenCuisine = city === "脆糕" || options.length <= 1;
  return (
    <div className={`filters${overlay ? " overlay" : ""}`}>
      <div className="flex items-center gap-2">
        <div className="search">
          <Icon name="search" />
          <input
            type="search"
            autoComplete="off"
            placeholder="搜店名、菜名或区域"
            aria-label="搜店名、菜名或区域"
            value={input}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={(e) => {
              composing.current = false;
              setInput(e.currentTarget.value);
              setQuery(e.currentTarget.value);
            }}
            onChange={(e) => {
              setInput(e.target.value);
              if (!composing.current) setQuery(e.target.value);
            }}
          />
          {input && (
            <button
              type="button"
              className="clear-btn"
              aria-label="清除搜索"
              onClick={() => {
                setInput("");
                setQuery("");
              }}
            >
              <Icon name="x" />
            </button>
          )}
        </div>
        {trailing}
      </div>
      <nav ref={nav} className="tabs" aria-label="城市">
        {tabs.map((c) => (
          <button
            type="button"
            key={c}
            className="tab"
            aria-pressed={city === c}
            onClick={() => {
              setCity(c);
              if (window.scrollY > 320) window.scrollTo({ top: 0, behavior: motion() });
            }}
          >
            <span>
              {c}
              <span className="n">{c === "全部" ? all.length : c === "脆糕" ? cake : counts.get(c)}</span>
            </span>
          </button>
        ))}
      </nav>
      <div className="filter-options" style={{ justifyContent: hiddenCuisine ? "flex-end" : "space-between" }}>
        <label className="control-label" hidden={hiddenCuisine}>
          <Icon name="filter" />
          <select value={cuisine} aria-label="菜系筛选" onChange={(e) => setCuisine(e.target.value)}>
            <option value="全部">全部菜系</option>
            {options.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="control-label">
          <Icon name="sort" />
          <select value={sort} aria-label="排序" onChange={(e) => setSort(e.target.value)}>
            <option value="mentions">提及次数</option>
            <option value="name">店名</option>
          </select>
        </label>
      </div>
    </div>
  );
}

class MapBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err) {
    /* 不吞错：原始异常打 console 并回传父级，兜底文案小字显示 */
    console.error("[cuifan-map] 地图组件加载/渲染失败", err);
    this.props.onError?.(err instanceof Error ? err.message : String(err));
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function App() {
  const [all, setAll] = useState([]);
  const [status, setStatus] = useState("loading");
  const [photoIndex, setPhotoIndex] = useState({});
  const [photoMap, setPhotoMap] = useState({});
  const [city, setCity] = useState("上海");
  const [cuisine, setCuisine] = useState("全部");
  const [sort, setSort] = useState("mentions");
  const [query, setQuery] = useState("");
  const [view, setView] = useState("list");
  const [pageSize, setPageSize] = useState(24);
  /* MapLibre 单引擎：地球全景 → flyTo 城市街道图，全程无切换接缝。 */
  const [mapStage, setMapStage] = useState("globe");
  const [flyingTo, setFlyingTo] = useState(null);
  const [mapCommand, setMapCommand] = useState({ nonce: 0, kind: "globe" });
  const [selectedKey, setSelectedKey] = useState(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [mapError, setMapError] = useState(null);
  const [tilesState, setTilesState] = useState("pending");

  const load = useCallback(() => {
    setStatus("loading");
    getJSON("data.json")
      .then(normalizeRows)
      .then((rows) => {
        setAll(rows);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
    getJSON("photo-index.json")
      .then((idx) => setPhotoIndex(idx && typeof idx === "object" ? idx : {}))
      .catch(() => setPhotoIndex({}));
  }, []);
  useEffect(load, [load]);

  const cityCounts = useMemo(() => {
    const m = new Map();
    for (const r of all) m.set(r.city, (m.get(r.city) ?? 0) + 1);
    return m;
  }, [all]);

  const inCity = useMemo(() => {
    if (city === "全部") return all;
    if (city === "脆糕") return all.filter((r) => category(r.cuisine) === CAKE);
    return all.filter((r) => r.city === city);
  }, [all, city]);

  const options = useMemo(() => {
    const m = new Map();
    for (const r of inCity) if (r.cuisine) m.set(category(r.cuisine), (m.get(category(r.cuisine)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [inCity]);

  useEffect(() => {
    if (cuisine !== "全部" && !options.includes(cuisine)) setCuisine("全部");
  }, [options, cuisine]);

  /* 搜索：多词 AND + NFKC 归一，匹配店名/招牌/菜系/区域/城市/描述/地址/
     推荐人 @username 与原文。 */
  const shown = useMemo(() => {
    const q = query.trim().split(/\s+/).filter(Boolean).map(norm);
    return inCity
      .filter(
        (r) =>
          (cuisine === "全部" || category(r.cuisine) === cuisine) &&
          q.every((t) =>
            norm(
              [
                r.name,
                r.signature,
                r.cuisine,
                category(r.cuisine),
                r.area,
                r.city,
                r.description,
                r.address,
                ...r.recommenders.map((rec) => `@${rec.username} ${rec.name} ${rec.text}`),
              ].join(" "),
            ).includes(t),
          ),
      )
      .sort((a, b) =>
        sort === "name" ? a.name.localeCompare(b.name, "zh-CN") : (b.mentions || 0) - (a.mentions || 0),
      );
  }, [inCity, cuisine, query, sort]);

  const pinned = useMemo(() => shown.filter(coords), [shown]);
  const selected = selectedKey == null ? null : (all.find((r) => restaurantKey(r) === selectedKey) ?? null);
  const photoOf = useCallback(
    (r) => directPhoto(r) || photoMap[restaurantKey(r)] || null,
    [photoMap],
  );
  const mapPlaces = useMemo(
    () =>
      pinned.map((r) => ({
        key: restaurantKey(r),
        name: r.name,
        lat: r.lat,
        lng: r.lng,
        photo: photoOf(r),
      })),
    [pinned, photoOf],
  );

  /* 地图标记要照片：把当前筛选结果涉及的分片整片载入缓存（构建版 photo
     已是独立文件路径，不走分片）。 */
  useEffect(() => {
    if (view !== "map") return;
    const needed = new Set();
    for (const r of pinned) {
      const key = restaurantKey(r);
      if (!directPhoto(r) && photoIndex[key] && !photoMap[key]) needed.add(photoIndex[key]);
    }
    if (selected) {
      const key = restaurantKey(selected);
      if (!directPhoto(selected) && photoIndex[key] && !photoMap[key]) needed.add(photoIndex[key]);
    }
    if (!needed.size) return;
    let live = true;
    Promise.all([...needed].map((n) => shard(n).catch(() => ({})))).then((parts) => {
      if (!live) return;
      setPhotoMap((prev) => {
        const next = { ...prev };
        for (const part of parts) Object.assign(next, part);
        return next;
      });
    });
    return () => {
      live = false;
    };
  }, [view, pinned, selected, photoIndex, photoMap]);

  const globeCities = useMemo(() => {
    const byCity = new Map();
    for (const r of all) {
      if (!coords(r)) continue;
      const arr = byCity.get(r.city) ?? [];
      arr.push(r);
      byCity.set(r.city, arr);
    }
    const median = (xs) => {
      const s = [...xs].sort((a, b) => a - b);
      return s[Math.floor(s.length / 2)] ?? 0;
    };
    return CITY_ORDER.filter((c) => byCity.has(c)).map((c) => {
      const rows = byCity.get(c) ?? [];
      return {
        name: c,
        count: cityCounts.get(c) ?? rows.length,
        lat: median(rows.map((r) => r.lat)),
        lng: median(rows.map((r) => r.lng)),
      };
    });
  }, [all, cityCounts]);

  const flyToCity = useCallback(
    (c) => {
      setFlyingTo(c);
      const places = all
        .filter((r) => r.city === c && coords(r))
        .map((r) => ({ key: restaurantKey(r), name: r.name, lat: r.lat, lng: r.lng, photo: photoOf(r) }));
      setMapCommand((prev) => ({ nonce: prev.nonce + 1, kind: "city", city: c, places }));
    },
    [all, photoOf],
  );

  const backToGlobe = useCallback(() => {
    setFlyingTo(null);
    setSelectedKey(null);
    setMapCommand((prev) => ({ nonce: prev.nonce + 1, kind: "globe" }));
  }, []);

  const resetPage = () => setPageSize(24);

  const pickCity = (c) => {
    setCity(c);
    setCuisine("全部");
    setSelectedKey(null);
    resetPage();
    if (view === "map") {
      if (c === "全部" || c === "脆糕") backToGlobe();
      else flyToCity(c);
    }
  };

  const switchView = (v) => {
    setView(v);
    if (v === "map") {
      backToGlobe();
      window.scrollTo({ top: 0 });
    }
  };

  /* 地图 tab 整页全屏：锁住页面滚动，往下拉不到卡片列表（地图 tab 无列表） */
  useEffect(() => {
    if (view !== "map") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.scrollTo({ top: 0 });
    return () => {
      document.body.style.overflow = prev;
    };
  }, [view]);

  /* 卡片照片点击 → 地图定位该店 */
  const onFocus = useCallback(
    (r) => {
      setCity(r.city);
      setCuisine("全部");
      setQuery("");
      setSelectedKey(restaurantKey(r));
      setView("map");
      resetPage();
      if (coords(r)) {
        setFlyingTo(r.city);
        setMapCommand((prev) => ({
          nonce: prev.nonce + 1,
          kind: "place",
          place: { key: restaurantKey(r), name: r.name, lat: r.lat, lng: r.lng, photo: photoOf(r) },
        }));
      } else {
        flyToCity(r.city);
      }
      window.scrollTo({ top: 0, behavior: motion() });
    },
    [flyToCity, photoOf],
  );

  const segControl = (compact) => (
    <div className={`seg${compact ? " compact" : ""}`} role="group" aria-label="视图切换">
      {["list", "map"].map((v) => (
        <button key={v} type="button" aria-pressed={view === v} onClick={() => switchView(v)}>
          <Icon name={v} />
          <span>{v === "list" ? "列表" : "地图"}</span>
        </button>
      ))}
    </div>
  );

  const filterProps = {
    all,
    city,
    setCity: pickCity,
    cuisine,
    setCuisine: (c) => {
      setCuisine(c);
      resetPage();
    },
    options,
    sort,
    setSort: (s) => {
      setSort(s);
      resetPage();
    },
    query,
    setQuery: (q) => {
      setQuery(q);
      resetPage();
    },
  };

  const mapFallback = (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6">
      <p className="text-center text-sm text-[var(--dim)]">地图暂时打不开，可以直接选城市看列表：</p>
      {mapError && (
        <p className="max-w-full break-all text-center text-[11px] leading-relaxed text-[var(--dim)]">
          {mapError}
        </p>
      )}
      <button
        type="button"
        aria-label="重试打开地图"
        onClick={() => {
          setMapError(null);
          setMapUnavailable(false);
        }}
        className="map-chip pressable"
      >
        重试地图
      </button>
      <div className="flex flex-wrap justify-center gap-2">
        {globeCities.map((c) => (
          <button
            key={c.name}
            type="button"
            aria-label={`查看${c.name}的店，${c.count} 家`}
            onClick={() => {
              pickCity(c.name);
              setView("list");
            }}
            className="map-chip pressable"
          >
            {c.name}
            <span className="text-xs text-[var(--dim)]">{c.count}</span>
          </button>
        ))}
      </div>
    </div>
  );

  /* 地图 tab：整页全屏地图自主探索。筛选为浮层，点中店铺才出信息面板，
     不放卡片列表、页面不滚动。 */
  if (view === "map") {
    return (
      <div className="relative h-dvh overflow-hidden text-[var(--text)]">
        <IconDefs />
        <section aria-label="地图" className="map-full">
          {!mapUnavailable ? (
            <MapBoundary
              fallback={mapFallback}
              onError={(reason) => {
                setMapError(reason);
                setMapUnavailable(true);
              }}
            >
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center">
                    <p className="text-sm text-[var(--dim)]">正在加载地图…</p>
                  </div>
                }
              >
                <MapLibreMap
                  cities={globeCities}
                  places={mapPlaces}
                  command={mapCommand}
                  selectedKey={selectedKey}
                  onPickCity={(c) => pickCity(c)}
                  onSelectPlace={(key) => setSelectedKey(key)}
                  onStageChange={(stage) => {
                    setMapStage(stage);
                    if (stage === "city") setFlyingTo(null);
                  }}
                  onTilesState={setTilesState}
                  onUnavailable={(reason) => {
                    setMapError(reason);
                    setMapUnavailable(true);
                  }}
                />
              </Suspense>
            </MapBoundary>
          ) : (
            mapFallback
          )}

          {/* 浮层筛选：搜索 + 城市页签 + 菜系/排序，不占地图主体 */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-3 pt-safe sm:px-5">
            <div className="pointer-events-auto mx-auto max-w-[1080px]">
              <Filters {...filterProps} overlay trailing={segControl(true)} />
            </div>
            <div className="mx-auto mt-2 flex max-w-[1080px] items-center gap-2">
              {mapStage === "city" ? (
                <>
                  <button
                    type="button"
                    aria-label="返回地球"
                    onClick={backToGlobe}
                    className="map-chip pressable pointer-events-auto shrink-0 whitespace-nowrap"
                  >
                    <span aria-hidden>←</span> 地球
                  </button>
                  <span className="map-chip shrink-0 whitespace-nowrap">
                    <span className="font-medium">{city}</span>
                    <span className="text-xs text-[var(--dim)]">{shown.length} 家</span>
                  </span>
                </>
              ) : (
                <span className="map-chip shrink-0 whitespace-nowrap">
                  <span className="font-medium">地球</span>
                  <span className="text-xs text-[var(--dim)]">
                    {flyingTo
                      ? `正在飞往${flyingTo}…`
                      : status === "loading"
                        ? "正在加载餐厅…"
                        : `${globeCities.length} 城 · ${all.length} 家`}
                  </span>
                </span>
              )}
              {tilesState === "unavailable" && !mapUnavailable && (
                <span className="map-chip min-w-0 text-xs text-[var(--dim)]">街道底图暂时加载不了，标记仍可点选</span>
              )}
            </div>
          </div>

          {mapStage === "globe" && !flyingTo && !mapUnavailable && !selected && (
            <p className="pointer-events-none absolute inset-x-0 bottom-safe-offset-24 z-10 text-center text-xs tracking-[0.08em] text-[var(--dim)]">
              拖动旋转 · 点城市气泡进入
            </p>
          )}

          {status === "error" && (
            <div className="map-info-card absolute inset-x-3 bottom-safe-offset-24 z-10 p-4 text-center sm:left-1/2 sm:right-auto sm:w-[380px] sm:-translate-x-1/2">
              <p className="text-sm">没能加载餐厅列表，数据还在。</p>
              <button type="button" className="load-more pressable" onClick={load}>
                重试
              </button>
            </div>
          )}

          {/* 点中店铺才显示的信息面板 */}
          {selected && (
            <article
              aria-label={`${selected.name} 信息`}
              className="map-info-card toast-in absolute inset-x-3 bottom-safe-offset-24 z-10 max-h-[52dvh] overflow-y-auto p-4 sm:bottom-safe-offset-6 sm:left-5 sm:right-auto sm:w-[400px]"
            >
              <div className="flex gap-3.5">
                {photoOf(selected) ? (
                  <img
                    src={photoOf(selected)}
                    alt={`${selected.name} 实拍`}
                    className="img-outline h-20 w-20 shrink-0 rounded-[17px] object-cover"
                  />
                ) : (
                  <div
                    aria-hidden
                    className="flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-[17px] bg-[var(--placeholder)]"
                  >
                    <span className="serif text-2xl leading-none text-[var(--dim)]">{selected.name.slice(0, 1)}</span>
                    <span className="text-[10px] tracking-[0.2em] text-[var(--dim)]">{category(selected.cuisine)}</span>
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="min-w-0 text-lg font-medium leading-snug [text-wrap:balance]">{selected.name}</h2>
                    <button
                      type="button"
                      aria-label="关闭店铺信息"
                      onClick={() => setSelectedKey(null)}
                      className="pressable -mr-2 -mt-2 flex min-w-11 shrink-0 items-center justify-center text-[var(--dim)] hover:text-[var(--text)]"
                    >
                      <Icon name="x" />
                    </button>
                  </div>
                  <p className="mt-0.5 text-xs tabular-nums text-[var(--dim)]">
                    {[selected.city, areaLabel(selected.area), category(selected.cuisine)].filter(Boolean).join(" · ")}
                    <span className="pl-2">
                      提及 <strong>{selected.mentions}</strong> 次
                    </span>
                  </p>
                  {selected.signature && (
                    <p className="mt-1.5 line-clamp-1 text-sm">
                      <span className="text-[var(--dim)]">招牌　</span>
                      {selected.signature}
                    </p>
                  )}
                </div>
              </div>
              {selected.recommenders.length > 0 ? (
                <RecommenderQuotes recommenders={selected.recommenders} compact />
              ) : (
                selected.description && (
                  <p className="mt-2.5 line-clamp-2 text-sm leading-[1.65] text-[var(--dim)] [text-wrap:pretty]">
                    {selected.description}
                  </p>
                )
              )}
              <RestaurantLinks restaurant={selected} className="map-links" />
            </article>
          )}
        </section>
      </div>
    );
  }

  /* 列表 tab：卡片罗列 */
  return (
    <div className="min-h-screen text-[var(--text)]">
      <IconDefs />
      <main className="cf-main pt-safe">
        <header className="cf-header">
          <div>
            <h1>脆饭地图</h1>
            <p className="cf-sub">{status === "ready" ? `${all.length} 家餐厅` : "Threads 餐厅推荐"}</p>
          </div>
          {segControl(false)}
        </header>

        <Filters {...filterProps} />

        <p className="count" aria-live="polite">
          {status === "loading"
            ? "正在加载餐厅…"
            : status === "error"
              ? "没能加载餐厅列表，刷新试试。"
              : `${city} ${shown.length} 家`}
        </p>

        <section className="grid" aria-label="餐厅列表">
          {status === "loading" ? (
            [0, 1, 2].map((n) => <div key={n} className="skeleton motion-safe:animate-pulse" aria-hidden />)
          ) : (
            shown
              .slice(0, pageSize)
              .map((r) => (
                <RestaurantCard
                  key={restaurantKey(r)}
                  r={r}
                  city={city}
                  selected={selectedKey === restaurantKey(r)}
                  onFocus={onFocus}
                  photoIndex={photoIndex}
                  photoMap={photoMap}
                />
              ))
          )}
        </section>

        {shown.length > pageSize && (
          <button type="button" className="load-more pressable" onClick={() => setPageSize((n) => n + 24)}>
            加载更多（{Math.min(pageSize, shown.length)}/{shown.length}）
            <Icon name="chevron-down" />
          </button>
        )}

        {status === "error" && (
          <div className="empty">
            <Icon name="search" />
            <p className="t">没能加载餐厅列表</p>
            <p>网络或服务暂时不可用，数据还在。</p>
            <button type="button" className="load-more pressable" onClick={load}>
              重试
            </button>
          </div>
        )}
        {status === "ready" && all.length === 0 && (
          <div className="empty">
            <Icon name="search" />
            <p className="t">还没有收录的店</p>
            <p>稍后再来看看。</p>
          </div>
        )}
        {status === "ready" && all.length > 0 && shown.length === 0 && (
          <div className="empty">
            <Icon name="search" />
            <p className="t">没有找到餐厅</p>
            <p>换个筛选条件，或清空搜索。</p>
            {query && (
              <button type="button" className="load-more pressable" onClick={() => setQuery("")}>
                清空搜索
              </button>
            )}
          </div>
        )}

        <footer className="cf-footer">
          <div className="foot-actions">
            <button type="button" className="foot-btn pressable" onClick={() => downloadRows(all)} disabled={status !== "ready"}>
              <Icon name="download" />
              下载餐厅列表
            </button>
          </div>
          <p className="mx-auto mt-4 max-w-prose text-center text-xs leading-[1.7] text-[var(--dim)]">
            收录 Threads 上被反复推荐的脆饭 / 脆糕店，只提及一次且赞数少于 10 的不收。卡片上的推荐语是推荐人本人在
            Threads 的原文，点 @用户名 可看原帖。地图位置未逐家核实，导航请按店名搜索。
          </p>
        </footer>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
