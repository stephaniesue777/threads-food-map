/* 静态公开版（GitHub Pages / Vercel）：与 Space 版同一套界面代码，
   数据层换成同目录 data.json + photo-index.json 照片分片（构建版照片为
   photos/<hash>.jpg 直链），只读——无删除 / 拉取 / owner 操作，
   markdown 下载在本地生成。MapLibre 地图懒加载，列表先行。 */
/* 页面结构与组件同步自 GitHub stephaniesue777/threads-food-map
   （main 718e7b5，PR#1 v2 + PR#2 修复）src/main.jsx：
   soft glass 卡片（右侧方图 / 无图小方块）、mention hearts、等宽图标动作行、
   吸顶毛玻璃筛选（搜索 pill + 城市 pill 页签 + 菜系/排序下拉）、
   照片按需懒加载（IntersectionObserver，仓库版 photo-index 分片的等价做法）、
   描述截断检测展开、24 家分页加载更多、空状态/骨架。
   保留 Space 独有：MapLibre 地球单引擎（用户选 B，替代仓库 Leaflet）、
   推荐人 @username + 原文、每周拉取、公开只读、markdown 下载。
   2026-12-24：用户要求去掉删除按钮——界面无删除/已删除入口，黑名单仅后台
   保留（牡丹楼仍在黑名单、每周拉取仍跳过），服务端 action 不动。
   数据以 Space 现库为准（264 家），不用仓库 data.json 旧快照。
   2026-12-24：列表/地图 tab 彻底分割——列表 tab 罗列卡片；地图 tab 整页
   全屏地图自主探索（地球/城市/店铺打点，点店才出信息面板，无卡片列表），
   筛选为地图浮层。底图内联自绘地球 + 瓦片多源回退，见 MapLibreMap.tsx。
   2026-12-24 地图页优化（参考用户发的「地图页面分享」合集 + AUREN 视频，
   只吸收交互/UI，不做社交功能）：照片气泡打点（菜系标签 pill + 圆形照片
   白描边 + 小尾巴，缩放三级 dot/photo/label）、聚合照片堆叠 + 数量角标、
   点选信息卡从气泡 morph 展开（大图在上、可上滑展开、关闭收回）、
   左上大字城市名 + 家数、底部悬浮品类筛选条（全部/脆糕/各菜系）、
   右侧圆形工具按钮（回地球/定位/缩放）。列表 tab 不动。
   2026-12-24 引用收起：默认只露一行（首字圆+@username+节选+条数），
   点开/上滑看全文，展开后 @用户名跳原帖。视觉曾改编辑感极简，用户
   要求回退，恢复上一版 soft glass（冷白低饱和、毛玻璃、胶囊控件）。
   仍只改本地 Space，不部署。
   2026-12-24 品牌视觉：原创吉祥物「脆脆」（暹罗小猫抱饭团坐定位针，
   见 brand.tsx）贯穿页眉/地图标题/空状态/无图气泡/页脚，点页眉猫会跳。 */
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Icon, IconDefs } from "./icons.jsx";
import { Mascot, MascotMark } from "./brand.jsx";
import { RestaurantLinks } from "./links.jsx";
import {
  CAKE,
  CITY_ORDER,
  areaLabel,
  category,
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

/* 地图懒加载：MapLibre 体积大，列表先渲染，进地图 tab 才拉。 */
const MapLibreMap = lazy(() =>
  import("./MapLibreMap.jsx").then((m) => ({ default: m.MapLibreMap })),
);
/* 照片：构建版 data.json 的 photo 是 photos/<hash>.jpg 直链；源码版 photo
   为 "" 时按 photo-index.json 分片懒加载进 PHOTO_MAP，加载完 bump
   photoVersion 触发重渲染（photoOf 是模块级纯读）。 */
const PHOTO_MAP = {};
let PHOTO_INDEX = {};
function photoOf(r) {
    return directPhoto(r) || PHOTO_MAP[restaurantKey(r)] || null;
}
/** 推荐人原文，含蓄呈现（EatStory 式）：卡片主体只露一行——小头像 +
    @username + 原文节选截断，细线隔开；点开才逐条看全文。数据不删、
    原文逐字不改，只是默认收起。forceExpanded 用于地图信息卡上滑展开。 */
function RecommenderQuotes({ recommenders, forceExpanded = false, onExpand, }) {
    const [open, setOpen] = useState(false);
    const [expandedTexts, setExpandedTexts] = useState(new Set());
    if (!recommenders.length)
        return null;
    const expanded = forceExpanded || open;
    const first = recommenders[0];
    const excerpt = first.text.replace(/\s+/g, " ").trim() || first.name;
    const toggleText = (i) => setExpandedTexts((prev) => {
        const next = new Set(prev);
        if (next.has(i))
            next.delete(i);
        else
            next.add(i);
        return next;
    });
    if (!expanded) {
        return (<div className="rec">
        <button type="button" className="rec-row pressable" aria-expanded={false} aria-label={`展开 ${recommenders.length} 条推荐原文，第一条来自 @${first.username}`} onClick={() => {
                setOpen(true);
                onExpand?.();
            }}>
          <span aria-hidden className="rec-ava">
            {(first.name || first.username).slice(0, 1).toUpperCase()}
          </span>
          <span className="rec-user">@{first.username}</span>
          {excerpt && <span className="rec-excerpt">{excerpt}</span>}
          <span className="rec-count" aria-hidden>
            {recommenders.length > 1 ? `${recommenders.length} 条` : ""}
            <Icon name="chevron-down"/>
          </span>
        </button>
      </div>);
    }
    return (<div className="rec">
      <ul className="rec-list">
        {recommenders.map((rec, i) => {
            const longText = rec.text.length > 220;
            const textExpanded = expandedTexts.has(i);
            return (<li key={`${rec.username}-${i}`} className="rec-item">
              <span aria-hidden className="rec-ava">
                {(rec.name || rec.username).slice(0, 1).toUpperCase()}
              </span>
              <div className="rec-body">
                <p className="rec-head">
                  {rec.source ? (<a href={rec.source} target="_blank" rel="noopener" aria-label={`在 Threads 查看 @${rec.username} 的推荐原文`} className="rec-user-link">
                      @{rec.username}
                    </a>) : (<span className="rec-user-link">@{rec.username}</span>)}
                  {rec.name && rec.name !== rec.username && <span className="rec-name">{rec.name}</span>}
                  {rec.via === "comment" && <span className="rec-via">评论推荐</span>}
                  {rec.likes > 0 && <span className="rec-likes">{rec.likes} 赞</span>}
                </p>
                {rec.text && (<>
                    <p className={`rec-text${longText && !textExpanded ? " clamped" : ""}`}>{rec.text}</p>
                    {longText && (<button type="button" className="rec-more pressable" aria-expanded={textExpanded} aria-label={`${textExpanded ? "收起" : "展开"} @${rec.username} 的推荐原文`} onClick={() => toggleText(i)}>
                        {textExpanded ? "收起" : "展开原文"}
                      </button>)}
                  </>)}
              </div>
            </li>);
        })}
      </ul>
      {!forceExpanded && (<button type="button" className="rec-collapse pressable" aria-expanded={true} onClick={() => setOpen(false)}>
          收起推荐
          <Icon name="chevron-down"/>
        </button>)}
    </div>);
}
/** 仓库版卡片：右侧方图（无图收窄为首字小方块）、mention hearts、
    描述截断检测、照片进入视口附近才加载（photo-index 分片的等价懒加载）。 */
function RestaurantCard({ r, city, selected, onFocus, }) {
    const photo = photoOf(r);
    const [nearViewport, setNearViewport] = useState(false);
    const [failed, setFailed] = useState(false);
    const [open, setOpen] = useState(false);
    const [truncated, setTruncated] = useState(false);
    const photoRef = useRef(null);
    const descRef = useRef(null);
    const hasPhoto = Boolean(photo) && !failed;
    const mappable = r.lat != null && r.lng != null;
    useEffect(() => {
        setFailed(false);
        if (!photo)
            return;
        if (!("IntersectionObserver" in window) || !photoRef.current) {
            setNearViewport(true);
            return;
        }
        const observer = new IntersectionObserver((items) => {
            if (items.some((x) => x.isIntersecting)) {
                setNearViewport(true);
                observer.disconnect();
            }
        }, { rootMargin: "240px" });
        observer.observe(photoRef.current);
        return () => observer.disconnect();
    }, [photo]);
    useEffect(() => {
        const el = descRef.current;
        if (!el || open)
            return;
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
    return (<article className={`card food-card${hasPhoto ? "" : " no-photo"}${selected ? " is-selected" : ""}`}>
      <button ref={photoRef} type="button" className="ph" aria-label={`${mappable ? "在地图上查看" : "位置未确认"} ${r.name}`} disabled={!mappable} onClick={() => onFocus(r)}>
        {hasPhoto && nearViewport ? (<img src={photo} alt={`${r.name} 实拍`} loading="lazy" decoding="async" onError={() => setFailed(true)}/>) : (<>
            <MascotMark size={46} className="ph-mascot"/>
            <span className="cu">{category(r.cuisine)}</span>
          </>)}
      </button>
      <div className="card-main">
        <h2>{r.name}</h2>
        <div className="card-meta">
          <p className="meta">
            {meta.map((v, j) => (<span key={j}>{v}</span>))}
          </p>
          <span className="mentions" title="已核对的提及；并非点赞数">
            <Icon name="heart"/>
            <span>提及</span>
            <strong>{r.mentions}</strong>
            <span>次</span>
          </span>
        </div>
        {r.signature && (<p className="sig">
            <span>招牌</span>
            {r.signature}
          </p>)}
      </div>
      <div className="detail">
        {r.recommenders.length > 0 ? (<RecommenderQuotes recommenders={r.recommenders}/>) : (r.description && (<>
              <p ref={descRef} className={`desc${open ? " open" : ""}`}>
                {r.description}
              </p>
              {(open || truncated) && (<button type="button" className="more" aria-expanded={open} aria-label={`${open ? "收起" : "展开"} ${r.name} 的介绍`} onClick={() => setOpen((x) => !x)}>
                  <span>{open ? "收起" : "展开"}</span>
                  <Icon name="chevron-down"/>
                </button>)}
            </>))}
      </div>
      <RestaurantLinks restaurant={r}/>
    </article>);
}
/** 仓库版筛选：搜索 pill（中文输入法 composing 处理）+ 城市 pill 页签
    （全部 / 脆糕 / 各城，带计数，选中自动滚入）+ 菜系/排序下拉。
    overlay 变体用于地图 tab 浮层（透明底、玻璃 pill）；trailing 放在搜索行右侧
    （地图 tab 的列表/地图分段控件）。 */
function Filters({ all, city, setCity, cuisine, setCuisine, options, sort, setSort, query, setQuery, overlay = false, hideOptions = false, trailing, }) {
    const nav = useRef(null);
    const composing = useRef(false);
    const [input, setInput] = useState(query);
    useEffect(() => {
        if (!composing.current)
            setInput(query);
    }, [query]);
    const counts = useMemo(() => {
        const o = new Map();
        for (const r of all)
            o.set(r.city, (o.get(r.city) ?? 0) + 1);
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
    return (<div className={`filters${overlay ? " overlay" : ""}`}>
      <div className="flex items-center gap-2">
      <div className="search">
        <Icon name="search"/>
        <input type="search" autoComplete="off" placeholder="搜店名、菜名或区域" aria-label="搜店名、菜名或区域" value={input} onCompositionStart={() => {
            composing.current = true;
        }} onCompositionEnd={(e) => {
            composing.current = false;
            setInput(e.currentTarget.value);
            setQuery(e.currentTarget.value);
        }} onChange={(e) => {
            setInput(e.target.value);
            if (!composing.current)
                setQuery(e.target.value);
        }}/>
        {input && (<button type="button" className="clear-btn" aria-label="清除搜索" onClick={() => {
                setInput("");
                setQuery("");
            }}>
            <Icon name="x"/>
          </button>)}
      </div>
      {trailing}
      </div>
      <nav ref={nav} className="tabs" aria-label="城市">
        {tabs.map((c) => (<button type="button" key={c} className="tab" aria-pressed={city === c} onClick={() => {
                setCity(c);
                if (window.scrollY > 320)
                    window.scrollTo({ top: 0, behavior: motion() });
            }}>
            <span>
              {c}
              <span className="n">{c === "全部" ? all.length : c === "脆糕" ? cake : counts.get(c)}</span>
            </span>
          </button>))}
      </nav>
      {!hideOptions && (<div className="filter-options" style={{ justifyContent: hiddenCuisine ? "flex-end" : "space-between" }}>
        <label className="control-label" hidden={hiddenCuisine}>
          <Icon name="filter"/>
          <select value={cuisine} aria-label="菜系筛选" onChange={(e) => setCuisine(e.target.value)}>
            <option value="全部">全部菜系</option>
            {options.map((c) => (<option key={c} value={c}>
                {c}
              </option>))}
          </select>
        </label>
        <label className="control-label">
          <Icon name="sort"/>
          <select value={sort} aria-label="排序" onChange={(e) => setSort(e.target.value)}>
            <option value="mentions">提及次数</option>
            <option value="name">店名</option>
          </select>
        </label>
      </div>)}
    </div>);
}
function App() {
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
    const [selectedId, setSelectedId] = useState(null);
    /* 信息卡 morph：记录气泡屏幕位置，卡片从该点放大展开/收回；
       sheetExpanded 为上滑展开全文，sheetClosing 为收回动画中 */
    const [sheetExpanded, setSheetExpanded] = useState(false);
    const [sheetClosing, setSheetClosing] = useState(false);
    const sheetOriginRef = useRef(null);
    const sheetRef = useRef(null);
    const dragRef = useRef(null);
    const [mapUnavailable, setMapUnavailable] = useState(false);
    const [mapError, setMapError] = useState(null);
    const [tilesState, setTilesState] = useState("pending");
    const [toast, setToast] = useState(null);
    const [mascotHop, setMascotHop] = useState(0);
    const toastTimer = useRef(null);
    const [all, setAll] = useState([]);
    const [loadState, setLoadState] = useState("pending");
    const [photoVersion, setPhotoVersion] = useState(0);
    const loadData = useCallback(() => {
        setLoadState("pending");
        getJSON("data.json")
            .then((rows) => {
            setAll(normalizeRows(rows));
            setLoadState("success");
        })
            .catch(() => setLoadState("error"));
        getJSON("photo-index.json")
            .then((idx) => {
            PHOTO_INDEX = idx && typeof idx === "object" ? idx : {};
            setPhotoVersion((n) => n + 1);
        })
            .catch(() => { });
    }, []);
    useEffect(loadData, [loadData]);
    const data = {
        isPending: loadState === "pending",
        isError: loadState === "error",
        isSuccess: loadState === "success",
        refetch: loadData,
    };
    /* 按需加载照片分片：只拉当前可见卡片 / 地图标记 / 选中店所在的分片 */
    const ensurePhotos = useCallback((rows) => {
        const needed = new Set();
        for (const r of rows) {
            const key = restaurantKey(r);
            if (!directPhoto(r) && PHOTO_INDEX[key] && !PHOTO_MAP[key])
                needed.add(PHOTO_INDEX[key]);
        }
        if (!needed.size)
            return;
        Promise.all([...needed].map((n) => shard(n).catch(() => ({})))).then((parts) => {
            let changed = false;
            for (const part of parts)
                for (const [k, v] of Object.entries(part))
                    if (!PHOTO_MAP[k]) {
                        PHOTO_MAP[k] = v;
                        changed = true;
                    }
            if (changed)
                setPhotoVersion((n) => n + 1);
        });
    }, []);
    const dismissToast = useCallback(() => {
        if (toastTimer.current)
            clearTimeout(toastTimer.current);
        setToast((t) => (t ? { ...t, leaving: true } : t));
        toastTimer.current = setTimeout(() => setToast(null), 150);
    }, []);
    const showToast = useCallback((text) => {
        if (toastTimer.current)
            clearTimeout(toastTimer.current);
        setToast({ text, leaving: false });
        toastTimer.current = setTimeout(dismissToast, 4000);
    }, [dismissToast]);
    /* 点页眉的脆脆：跳一下，轮换一句话（克制，不刷屏） */
    const pokeMascot = () => {
        const lines = ["脆脆在找饭吃", "这家是网友反复推荐的", "点城市气泡，脆脆带你飞过去"];
        showToast(lines[mascotHop % lines.length]);
        setMascotHop((n) => n + 1);
    };
    const downloadMd = () => downloadRows(all);
    const cityCounts = useMemo(() => {
        const m = new Map();
        for (const r of all)
            m.set(r.city, (m.get(r.city) ?? 0) + 1);
        return m;
    }, [all]);
    const inCity = useMemo(() => {
        if (city === "全部")
            return all;
        if (city === "脆糕")
            return all.filter((r) => category(r.cuisine) === CAKE);
        return all.filter((r) => r.city === city);
    }, [all, city]);
    const options = useMemo(() => {
        const m = new Map();
        for (const r of inCity)
            if (r.cuisine)
                m.set(category(r.cuisine), (m.get(category(r.cuisine)) ?? 0) + 1);
        return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
    }, [inCity]);
    useEffect(() => {
        if (cuisine !== "全部" && !options.includes(cuisine))
            setCuisine("全部");
    }, [options, cuisine]);
    /* 仓库版搜索：多词 AND + NFKC 归一，匹配店名/招牌/菜系/区域/城市/描述/地址，
       另加推荐人 @username 与原文（Space 独有数据）。 */
    const shown = useMemo(() => {
        const q = query.trim().split(/\s+/).filter(Boolean).map(norm);
        return inCity
            .filter((r) => (cuisine === "全部" || category(r.cuisine) === cuisine) &&
            q.every((t) => norm([
                r.name,
                r.signature,
                r.cuisine,
                category(r.cuisine),
                r.area,
                r.city,
                r.description,
                r.address,
                ...r.recommenders.map((rec) => `@${rec.username} ${rec.name} ${rec.text}`),
            ].join(" ")).includes(t)))
            .sort((a, b) => sort === "name" ? a.name.localeCompare(b.name, "zh-CN") : (b.mentions || 0) - (a.mentions || 0));
    }, [inCity, cuisine, query, sort]);
    const pinned = useMemo(() => shown.filter((r) => r.lat != null && r.lng != null), [shown]);
    const selected = selectedId == null ? null : (all.find((r) => r.id === selectedId) ?? null);
    const mapPlaces = useMemo(() => pinned.map((r) => ({
        id: r.id,
        name: r.name,
        lat: r.lat,
        lng: r.lng,
        photo: photoOf(r),
        category: category(r.cuisine),
    })), [pinned, photoVersion]);
    /* 底部品类条计数（当前城市内各菜系） */
    const cuisineCounts = useMemo(() => {
        const m = new Map();
        for (const r of inCity)
            if (r.cuisine)
                m.set(category(r.cuisine), (m.get(category(r.cuisine)) ?? 0) + 1);
        return m;
    }, [inCity]);
    const globeCities = useMemo(() => {
        const byCity = new Map();
        for (const r of all) {
            if (r.lat == null || r.lng == null)
                continue;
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
            const topPhoto = [...rows]
                .filter((r) => photoOf(r))
                .sort((a, b) => (b.mentions || 0) - (a.mentions || 0))[0];
            return {
                name: c,
                count: cityCounts.get(c) ?? rows.length,
                lat: median(rows.map((r) => r.lat)),
                lng: median(rows.map((r) => r.lng)),
                photo: topPhoto ? photoOf(topPhoto) : null,
            };
        });
    }, [all, cityCounts, photoVersion]);
    /* 照片分片按需加载：可见卡片 + 选中店 + 地球气泡候选（每城提及前三）；
       地图 tab 里当前筛选的全部标记。photoVersion 变化后 photoOf 才有图。 */
    useEffect(() => {
        const rows = [...shown.slice(0, pageSize)];
        if (selected)
            rows.push(selected);
        if (view === "map")
            rows.push(...pinned);
        const byCity = new Map();
        for (const r of all) {
            const arr = byCity.get(r.city) ?? [];
            arr.push(r);
            byCity.set(r.city, arr);
        }
        for (const rowsInCity of byCity.values())
            rows.push(...[...rowsInCity].sort((a, b) => (b.mentions || 0) - (a.mentions || 0)).slice(0, 3));
        ensurePhotos(rows);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shown, pageSize, selected, view, pinned, all, ensurePhotos, photoVersion]);
    const flyToCity = useCallback((c) => {
        setFlyingTo(c);
        const places = all
            .filter((r) => r.city === c && r.lat != null && r.lng != null)
            .map((r) => ({
            id: r.id,
            name: r.name,
            lat: r.lat,
            lng: r.lng,
            photo: photoOf(r),
            category: category(r.cuisine),
        }));
        setMapCommand((prev) => ({ nonce: prev.nonce + 1, kind: "city", city: c, places }));
    }, [all, photoVersion]);
    const backToGlobe = useCallback(() => {
        setFlyingTo(null);
        setSelectedId(null);
        setMapCommand((prev) => ({ nonce: prev.nonce + 1, kind: "globe" }));
    }, []);
    const resetPage = () => setPageSize(24);
    const pickCity = (c) => {
        setCity(c);
        /* 菜系筛选跨城市保留（新城市没有该菜系时由 options effect 自动清掉），
           地球上先选「脆糕」再进城市仍只看脆糕 */
        setSelectedId(null);
        setSheetExpanded(false);
        resetPage();
        if (view === "map") {
            if (c === "全部" || c === "脆糕")
                backToGlobe();
            else
                flyToCity(c);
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
        if (view !== "map")
            return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        window.scrollTo({ top: 0 });
        return () => {
            document.body.style.overflow = prev;
        };
    }, [view]);
    /* 卡片照片点击 → 地图定位该店（仓库版 onFocus + Space 地球飞行） */
    const onFocus = useCallback((r) => {
        setCity(r.city);
        setCuisine("全部");
        setQuery("");
        setSelectedId(r.id);
        setView("map");
        resetPage();
        if (r.lat != null && r.lng != null) {
            setFlyingTo(r.city);
            setMapCommand((prev) => ({
                nonce: prev.nonce + 1,
                kind: "place",
                place: {
                    id: r.id,
                    name: r.name,
                    lat: r.lat,
                    lng: r.lng,
                    photo: photoOf(r),
                    category: category(r.cuisine),
                },
            }));
        }
        else {
            flyToCity(r.city);
        }
        window.scrollTo({ top: 0, behavior: motion() });
    }, [flyToCity]);
    /* 点选气泡 → 信息卡从气泡位置 morph 展开；点地图空白/关闭 → 收回气泡 */
    const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const selectPlace = useCallback((id, origin) => {
        if (id == null) {
            setSelectedId(null);
            setSheetExpanded(false);
            return;
        }
        sheetOriginRef.current = origin ?? null;
        setSheetClosing(false);
        setSheetExpanded(false);
        setSelectedId(id);
    }, []);
    useEffect(() => {
        if (selectedId == null || sheetClosing)
            return;
        const el = sheetRef.current;
        const origin = sheetOriginRef.current;
        if (!el || reducedMotion())
            return;
        if (origin) {
            const rect = el.getBoundingClientRect();
            const dx = origin.x - (rect.left + rect.width / 2);
            const dy = origin.y - (rect.top + rect.height / 2);
            el.animate([
                {
                    transform: `translate(${dx}px, ${dy}px) scale(0.13)`,
                    opacity: 0.35,
                    borderRadius: "999px",
                },
                { transform: "translate(0, 0) scale(1)", opacity: 1, borderRadius: "26px" },
            ], { duration: 430, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" });
        }
        else {
            el.animate([
                { transform: "translateY(26px) scale(0.98)", opacity: 0 },
                { transform: "translateY(0) scale(1)", opacity: 1 },
            ], { duration: 320, easing: "cubic-bezier(0.2, 0, 0, 1)" });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedId]);
    const closeSheet = useCallback(() => {
        const el = sheetRef.current;
        const origin = sheetOriginRef.current;
        if (!el || reducedMotion()) {
            setSelectedId(null);
            setSheetExpanded(false);
            return;
        }
        setSheetClosing(true);
        const rect = el.getBoundingClientRect();
        const dx = origin ? origin.x - (rect.left + rect.width / 2) : 0;
        const dy = origin ? origin.y - (rect.top + rect.height / 2) : 30;
        const anim = el.animate([
            { transform: "translate(0, 0) scale(1)", opacity: 1, borderRadius: "26px" },
            {
                transform: `translate(${dx}px, ${dy}px) scale(${origin ? 0.13 : 0.97})`,
                opacity: 0,
                borderRadius: origin ? "999px" : "26px",
            },
        ], { duration: 260, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" });
        anim.onfinish = () => {
            setSelectedId(null);
            setSheetExpanded(false);
            setSheetClosing(false);
        };
    }, []);
    /* 底部品类条：全部 / 脆糕 / 各菜系（参考截图底部悬浮筛选条） */
    const pickCategory = (cat) => {
        setSelectedId(null);
        setSheetExpanded(false);
        resetPage();
        if (cat === "全部") {
            setCuisine("全部");
            if (city === "脆糕")
                pickCity("全部");
            else if (city !== "全部")
                flyToCity(city);
            return;
        }
        if (cat === CAKE && city === "全部") {
            pickCity("脆糕");
            return;
        }
        const next = cuisine === cat ? "全部" : cat;
        setCuisine(next);
        /* 框选该品类店铺，避免停留在上一家店的高倍率空图上 */
        if (city !== "全部" && city !== "脆糕") {
            const places = all
                .filter((r) => r.city === city &&
                r.lat != null &&
                r.lng != null &&
                (next === "全部" || category(r.cuisine) === next))
                .map((r) => ({
                id: r.id,
                name: r.name,
                lat: r.lat,
                lng: r.lng,
                photo: photoOf(r),
                category: category(r.cuisine),
            }));
            if (places.length) {
                setMapCommand((prev) => ({ nonce: prev.nonce + 1, kind: "city", city, places }));
            }
        }
    };
    const locateMe = () => {
        if (!("geolocation" in navigator)) {
            showToast("这个浏览器不支持定位");
            return;
        }
        navigator.geolocation.getCurrentPosition((pos) => {
            setMapCommand((prev) => ({
                nonce: prev.nonce + 1,
                kind: "user",
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
            }));
        }, () => showToast("定位没打开，检查一下位置权限"), { timeout: 8000, maximumAge: 60000 });
    };

    const segControl = (compact) => (<div className={`seg${compact ? " compact" : ""}`} role="group" aria-label="视图切换">
      {["list", "map"].map((v) => (<button key={v} type="button" aria-pressed={view === v} onClick={() => switchView(v)}>
          <Icon name={v}/>
          <span>{v === "list" ? "列表" : "地图"}</span>
        </button>))}
    </div>);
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
    const toastEl = (<div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-safe-offset-4 z-[600] flex justify-center px-5">
      {toast && (<div className={`${toast.leaving ? "toast-out" : "toast-in"} pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-transparent bg-[var(--text)] py-1 pl-4 pr-1 text-sm text-[var(--bg)] shadow-[var(--shadow-toast)]`}>
          <span className="min-w-0 py-2">{toast.text}</span>
          <button type="button" aria-label="关闭提示" onClick={dismissToast} className="pressable flex min-w-11 shrink-0 items-center justify-center">
            <Icon name="x"/>
          </button>
        </div>)}
    </div>);
    /* 地图 tab：整页全屏地图自主探索。筛选为浮层，点中店铺才出信息面板，
       不放卡片列表、页面不滚动。 */
    if (view === "map") {
        return (<div className="relative h-dvh overflow-hidden text-[var(--text)]">
        <IconDefs />
        <section aria-label="地图" className="map-full">
          {!mapUnavailable ? (<Suspense fallback={<div className="flex h-full flex-col items-center justify-center gap-4 px-6">
              <Mascot size={84} className="mascot-bob"/>
              <p className="text-center text-sm text-[var(--dim)]">脆脆正在展开地图…</p>
            </div>}><MapLibreMap cities={globeCities} places={mapPlaces} command={mapCommand} selectedId={selectedId} onPickCity={(c) => pickCity(c)} onSelectPlace={selectPlace} onStageChange={(stage) => {
                    setMapStage(stage);
                    if (stage === "city")
                        setFlyingTo(null);
                }} onTilesState={setTilesState} onUnavailable={(reason) => {
                    setMapError(reason);
                    setMapUnavailable(true);
                }}/></Suspense>) : (<div className="flex h-full flex-col items-center justify-center gap-4 px-6">
              <Mascot size={84} className="mascot-bob"/>
              <p className="text-center text-sm text-[var(--dim)]">
                地图暂时打不开，可以直接选城市看列表：
              </p>
              {mapError && (<p className="max-w-full break-all text-center text-[11px] leading-relaxed text-[var(--dim)]">
                  {mapError}
                </p>)}
              <button type="button" aria-label="重试打开地图" onClick={() => {
                    setMapError(null);
                    setMapUnavailable(false);
                }} className="map-chip pressable">
                重试地图
              </button>
              <div className="flex flex-wrap justify-center gap-2">
                {globeCities.map((c) => (<button key={c.name} type="button" aria-label={`查看${c.name}的店，${c.count} 家`} onClick={() => {
                        pickCity(c.name);
                        setView("list");
                    }} className="map-chip pressable">
                    {c.name}
                    <span className="text-xs text-[var(--dim)]">{c.count}</span>
                  </button>))}
              </div>
            </div>)}

          {/* 信息层级（参考地图合集截图）：左上大字城市名 + 家数，
                搜索/城市页签浮层在下，不占地图主体 */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-3 pt-safe sm:px-5">
            <div className="mx-auto max-w-[1080px]">
              <div className="flex items-start justify-between gap-3 px-1 pt-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Mascot size={38} className="map-mascot"/>
                  <div className="min-w-0">
                  <h1 className="map-title">
                    {mapStage === "city" && city !== "全部" && city !== "脆糕" ? city : "脆饭地图"}
                  </h1>
                  <p className="map-subtitle mt-0.5">
                    {flyingTo
                ? `正在飞往${flyingTo}…`
                : data.isPending
                    ? "正在加载餐厅…"
                    : mapStage === "city" && city !== "全部" && city !== "脆糕"
                        ? `${shown.length} 家${cuisine !== "全部" ? `，${cuisine === CAKE ? "脆糕" : cuisine}` : ""}${query ? `，搜“${query}”` : ""}`
                        : `${globeCities.length} 城，共 ${all.length} 家`}
                  </p>
                  </div>
                </div>
                <div className="pointer-events-auto shrink-0">{segControl(true)}</div>
              </div>
              <div className="pointer-events-auto mt-2.5">
                <Filters {...filterProps} overlay hideOptions/>
              </div>
              {tilesState === "unavailable" && !mapUnavailable && (<span className="map-chip mt-2 text-xs text-[var(--dim)]">街道底图暂时加载不了，标记仍可点选</span>)}
            </div>
          </div>

          {/* 右侧圆形工具按钮：回地球 / 定位 / 缩放 */}
          {!mapUnavailable && (<div className="map-tools absolute right-3 bottom-safe-offset-24 z-20 sm:right-5">
              <button type="button" aria-label="返回地球" onClick={backToGlobe} className="map-tool-btn pressable">
                <Icon name="globe"/>
              </button>
              <button type="button" aria-label="定位到我的位置" onClick={locateMe} className="map-tool-btn pressable">
                <Icon name="locate"/>
              </button>
              <button type="button" aria-label="放大地图" onClick={() => setMapCommand((prev) => ({ nonce: prev.nonce + 1, kind: "zoom", delta: 1 }))} className="map-tool-btn pressable">
                <Icon name="plus"/>
              </button>
              <button type="button" aria-label="缩小地图" onClick={() => setMapCommand((prev) => ({ nonce: prev.nonce + 1, kind: "zoom", delta: -1 }))} className="map-tool-btn pressable">
                <Icon name="minus"/>
              </button>
            </div>)}

          {mapStage === "globe" && !flyingTo && !mapUnavailable && !selected && (<p className="pointer-events-none absolute inset-x-0 bottom-safe-offset-24 z-10 text-center text-xs text-[var(--dim)]">
              拖动旋转 · 点城市气泡进入
            </p>)}

          {data.isError && (<div className="map-info-card absolute inset-x-3 bottom-safe-offset-24 z-10 p-4 text-center sm:left-1/2 sm:right-auto sm:w-[380px] sm:-translate-x-1/2">
              <p className="text-sm">没能加载餐厅列表，数据还在。</p>
              <button type="button" className="load-more pressable" onClick={() => void data.refetch()}>
                重试
              </button>
            </div>)}

          {/* 底部：点选信息卡（从气泡 morph 展开）+ 悬浮品类筛选条 */}
          <div className="absolute inset-x-3 bottom-safe-offset-4 z-20 mx-auto flex max-w-[1080px] flex-col gap-2.5 sm:inset-x-5">
            {selected && (<article ref={sheetRef} aria-label={`${selected.name} 信息`} className={`map-sheet${sheetExpanded ? " is-expanded" : ""} w-full sm:w-[420px]`} style={{ maxHeight: sheetExpanded ? "78dvh" : "58dvh" }}>
                <div className="map-sheet-scroll">
                  <div className="sheet-hero">
                    {photoOf(selected) ? (<img src={photoOf(selected)} alt={`${selected.name} 实拍`}/>) : (<div aria-hidden className="sheet-hero-fallback">
                        <Mascot size={76}/>
                        <span className="text-[11px]">{category(selected.cuisine) || "脆饭"}</span>
                      </div>)}
                    <button type="button" className="sheet-handle" aria-label={sheetExpanded ? "收起店铺信息" : "展开店铺信息看全文"} aria-expanded={sheetExpanded} onPointerDown={(e) => {
                    dragRef.current = { startY: e.clientY, moved: false };
                    e.currentTarget.setPointerCapture(e.pointerId);
                }} onPointerMove={(e) => {
                    const drag = dragRef.current;
                    if (!drag)
                        return;
                    const dy = e.clientY - drag.startY;
                    if (Math.abs(dy) > 8)
                        drag.moved = true;
                    if (dy < -46 && !sheetExpanded) {
                        setSheetExpanded(true);
                        dragRef.current = null;
                    }
                    else if (dy > 64 && sheetExpanded) {
                        setSheetExpanded(false);
                        dragRef.current = null;
                    }
                    else if (dy > 84 && !sheetExpanded) {
                        dragRef.current = null;
                        closeSheet();
                    }
                }} onPointerUp={() => {
                    const drag = dragRef.current;
                    dragRef.current = null;
                    if (drag && !drag.moved)
                        setSheetExpanded((v) => !v);
                }}/>
                    <button type="button" aria-label="关闭店铺信息" onClick={closeSheet} className="sheet-close pressable">
                      <Icon name="x"/>
                    </button>
                  </div>
                  <div className="p-4 pt-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="min-w-0 text-xl font-semibold leading-snug [text-wrap:balance]">
                        {selected.name}
                      </h2>
                      <span className="mentions mt-1 inline-flex shrink-0 items-center gap-1 text-xs tabular-nums text-[var(--dim)]">
                        <Icon name="heart"/>
                        提及 <strong className="text-[var(--text)]">{selected.mentions}</strong> 次
                      </span>
                    </div>
                    <p className="mt-1 text-xs tabular-nums text-[var(--dim)]">
                      {[selected.city, areaLabel(selected.area) || "区域未确认", category(selected.cuisine)]
                    .filter(Boolean)
                    .join(" / ")}
                    </p>
                    {selected.signature && (<p className="mt-2 text-sm leading-[1.6]">
                        <span className="text-[var(--dim)]">招牌　</span>
                        {selected.signature}
                      </p>)}
                    {selected.recommenders.length > 0 ? (<RecommenderQuotes recommenders={selected.recommenders} forceExpanded={sheetExpanded} onExpand={() => setSheetExpanded(true)}/>) : (selected.description && (<p className={`mt-2.5 text-sm leading-[1.65] text-[var(--dim)] [text-wrap:pretty] ${sheetExpanded ? "" : "line-clamp-2"}`}>
                          {selected.description}
                        </p>))}
                    <RestaurantLinks restaurant={selected} className="map-links"/>
                  </div>
                </div>
              </article>)}

            {/* 底部悬浮品类筛选条：全部 / 脆糕 / 各菜系 */}
            <nav className="map-catbar" aria-label="品类筛选">
              {[
                { label: "全部", value: "全部", count: inCity.length },
                ...(cuisineCounts.has(CAKE) || city === "全部"
                    ? [
                        {
                            label: "脆糕",
                            value: CAKE,
                            count: city === "全部"
                                ? all.filter((r) => category(r.cuisine) === CAKE).length
                                : (cuisineCounts.get(CAKE) ?? 0),
                        },
                    ]
                    : []),
                ...options
                    .filter((c) => c !== CAKE)
                    .map((c) => ({ label: c, value: c, count: cuisineCounts.get(c) ?? 0 })),
            ].map((cat) => {
                const active = cat.value === "全部"
                    ? cuisine === "全部" && city !== "脆糕"
                    : cuisine === cat.value || (cat.value === CAKE && city === "脆糕");
                return (<button key={cat.value} type="button" className="map-cat pressable" aria-pressed={active} aria-label={`筛选${cat.label}，${cat.count} 家`} onClick={() => pickCategory(cat.value)}>
                    <span className="cat-ini" aria-hidden>
                      {cat.label === "脆糕" ? <MascotMark size={20}/> : cat.label.slice(0, 1)}
                    </span>
                    {cat.label}
                    <span className="cat-n">{cat.count}</span>
                  </button>);
            })}
            </nav>
          </div>
        </section>
        {toastEl}
      </div>);
    }
    /* 列表 tab：仓库版卡片罗列 */
    return (<div className="min-h-screen text-[var(--text)]">
      <IconDefs />
      <main className="cf-main pt-safe">
        <header className="cf-header">
          <div className="cf-brand">
            <button type="button" className="mascot-btn pressable" aria-label="脆脆，脆饭地图的吉祥物，点它打个招呼" onClick={pokeMascot}>
              <Mascot key={mascotHop} size={52} className={mascotHop ? "mascot-hop" : "mascot-bob"}/>
            </button>
            <div>
            <h1>
              脆饭地图<span className="brand-dot" aria-hidden/>
            </h1>
            <p className="cf-sub">
              {data.isSuccess ? `${all.length} 家餐厅` : "Threads 餐厅推荐"}
            </p>
            </div>
          </div>
          {segControl(false)}
        </header>

        <Filters {...filterProps}/>

        <p className="count" aria-live="polite">
          {data.isPending
            ? "正在加载餐厅…"
            : data.isError
                ? "没能加载餐厅列表，刷新试试。"
                : `${city} ${shown.length} 家`}
        </p>

        <section className="grid" aria-label="餐厅列表">
          {data.isPending ? (<>
              <div className="loading-mascot" aria-hidden>
                <Mascot size={72} className="mascot-bob"/>
                <p>脆脆正在翻推荐…</p>
              </div>
              {[0, 1, 2].map((n) => (<div key={n} className="skeleton motion-safe:animate-pulse" aria-hidden/>))}
            </>) : (shown
            .slice(0, pageSize)
            .map((r) => (<RestaurantCard key={r.id} r={r} city={city} selected={selectedId === r.id} onFocus={onFocus}/>)))}
        </section>

        {shown.length > pageSize && (<button type="button" className="load-more pressable" onClick={() => setPageSize((n) => n + 24)}>
            加载更多（{Math.min(pageSize, shown.length)}/{shown.length}）
            <Icon name="chevron-down"/>
          </button>)}

        {data.isError && (<div className="empty">
            <Mascot size={80} className="mascot-bob"/>
            <p className="t">没能加载餐厅列表</p>
            <p>网络或服务暂时不可用，数据还在。</p>
            <button type="button" className="load-more pressable" onClick={() => void data.refetch()}>
              重试
            </button>
          </div>)}
        {data.isSuccess && all.length === 0 && (<div className="empty">
            <Mascot size={80} className="mascot-bob"/>
            <p className="t">还没有收录的店</p>
            <p>稍后再来看看。</p>
          </div>)}
        {data.isSuccess && all.length > 0 && shown.length === 0 && (<div className="empty">
            <Mascot size={80} className="mascot-bob"/>
            <p className="t">没有找到餐厅</p>
            <p>换个筛选条件，或清空搜索。</p>
            {query && (<button type="button" className="load-more pressable" onClick={() => setQuery("")}>
                清空搜索
              </button>)}
          </div>)}

        <footer className="cf-footer">
          <div className="foot-brand" aria-hidden>
            <MascotMark size={30}/>
            <span>脆饭地图 · 脆脆陪你找饭吃</span>
          </div>
          <div className="foot-actions">
            <button type="button" className="foot-btn pressable" onClick={downloadMd} disabled={data.isPending}>
              <Icon name="download"/>
              下载餐厅列表
            </button>
          </div>
          <p className="mx-auto mt-4 max-w-prose text-center text-xs leading-[1.7] text-[var(--dim)]">
            {"收录 Threads 上被反复推荐的脆饭 / 脆糕店，只提及一次且赞数少于 10 的不收。卡片上的推荐语是推荐人本人在 Threads 的原文，点推荐行展开全文，展开后点 @用户名 可看原帖。"}
          </p>
        </footer>
      </main>
      {toastEl}
    </div>);
}

createRoot(document.getElementById("root")).render(<App />);
