import React from "react";
import { Icon } from "./icons.jsx";
import { areaLabel } from "./data.js";
const DP = { 上海: 1, 北京: 2, 杭州: 3, 广州: 4, 成都: 8, 大连: 19, 郑州: 160 };
const enc = encodeURIComponent;
export const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function meituanLinks(r) {
    const area = areaLabel(r.area);
    const keyword = [r.name, area && !r.name.includes(area) ? area : "", r.city].filter(Boolean).join(" ");
    /* 数据若带 meituan_poi_id 则直达门店页，否则走搜索（与旧导出版一致） */
    const poi = String(r.meituan_poi_id ?? "");
    if (/^[1-9]\d*$/.test(poi)) {
        return {
            app: `imeituan://www.meituan.com/mrn?mrn_biz=meishi&mrn_entry=food-poi&mrn_component=food-poi&poiId=${poi}`,
            web: `https://www.meituan.com/shop/${poi}`,
        };
    }
    return {
        app: `imeituan://www.meituan.com/search?q=${enc(keyword)}`,
        web: `https://www.baidu.com/s?wd=${enc(`site:meituan.com ${keyword}`)}`,
    };
}
function amapLinks(r) {
    const keyword = [r.name, areaLabel(r.area)].filter(Boolean).join(" ");
    const app = (/Android/i.test(navigator.userAgent)
        ? "androidamap://poi?sourceApplication=threads-food-map&keywords="
        : "iosamap://poi?sourceApplication=threads-food-map&name=") +
        enc([r.city, keyword].filter(Boolean).join(" ")) +
        "&dev=0";
    const web = `https://uri.amap.com/search?keyword=${enc(keyword)}&city=${enc(r.city)}&view=list&src=threads-food-map&callnative=0`;
    return { app, web };
}
let cancelAppLaunch = () => { };
function launch(e, app, fallback, direct) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !isMobile())
        return;
    if (!direct)
        e.preventDefault();
    cancelAppLaunch();
    let timer;
    const cancel = () => {
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("pagehide", cancel);
    };
    const onVisibility = () => {
        if (document.hidden)
            cancel();
    };
    cancelAppLaunch = cancel;
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", cancel);
    const started = Date.now();
    timer = setTimeout(() => {
        cancel();
        if (!document.hidden && document.hasFocus() && Date.now() - started < 3500)
            window.location.assign(fallback);
    }, 1800);
    if (!direct)
        window.location.href = app;
}
function ActionLink({ kind, icon, label, href, aria, title, app, web, direct = false, }) {
    return (<a className={`link app-${kind}`} href={href} target={direct ? "_self" : "_blank"} rel="noopener" title={title} aria-label={aria} onClick={app && web ? (e) => launch(e, app, web, direct) : undefined}>
      <Icon name={icon}/>
      <span>{label}</span>
    </a>);
}
/** 卡片与地图信息卡共用的等宽图标动作行 */
export function RestaurantLinks({ restaurant: r, className = "links", }) {
    const dp = DP[r.city];
    const mobile = isMobile();
    const mt = meituanLinks(r);
    const amap = amapLinks(r);
    return (<div className={className}>
      {dp != null ? (<>
          <ActionLink kind="meituan" icon="bag" label="美团" href={mt.web} app={mt.app} web={mt.web} title="手机优先打开美团 App；未安装时使用网页查找" aria={`在美团搜索门店 ${r.name}`}/>
          <ActionLink kind="dianping" icon="review" label="大众点评" href={`https://www.dianping.com/search/keyword/${dp}/0_${enc(r.name)}`} aria={`在大众点评查看 ${r.name}`}/>
          <ActionLink kind="amap" icon="navigation" label="高德地图" href={mobile ? amap.app : amap.web} app={mobile ? amap.app : undefined} web={amap.web} direct={mobile} aria={`在高德地图搜索 ${r.name}`}/>
        </>) : (<ActionLink kind="google" icon="pin" label="Google Maps" href={`https://www.google.com/maps/search/?api=1&query=${enc([r.name, r.area, r.city].filter(Boolean).join(" "))}`} aria={`在 Google Maps 打开 ${r.name}`}/>)}
      <ActionLink kind="apple" icon="apple-map" label="Apple 地图" href={`https://maps.apple.com/?q=${enc(`${r.name} ${r.city}`)}`} aria={`在 Apple 地图打开 ${r.name}`}/>
    </div>);
}
