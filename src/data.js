/* 数据小工具：菜系别名归一、NFKC 搜索归一、区域标签清洗、照片分片懒加载、
   markdown 列表下载。数据来自同目录 data.json（含推荐人原文），
   照片来自 photo-index.json 指向的 photos-*.json 分片；构建版（scripts/build.py）
   会把照片转成 photos/<hash>.jpg 独立文件并写进 data.json 的 photo 字段，
   两种形态前端都认。 */
export const CITY_ORDER = ["北京", "上海", "杭州", "成都", "广州", "郑州", "大连", "纽约", "首尔", "东京", "加州湾区"];
export const CAKE = "面包甜品";

const ALIASES = {
  泰国菜: "泰餐",
  泰菜: "泰餐",
  上海菜: "本帮菜",
  韩式: "韩餐",
  甜品: "面包甜品",
  糖水甜品: "面包甜品",
  粤菜酒家: "粤菜",
  "奶茶/茶饮": "茶饮",
};

/** 菜系归一（原始字段不改，只影响筛选/展示分类） */
export const category = (cuisine) => ALIASES[cuisine] || cuisine || "";

export const norm = (v) =>
  String(v ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, "");

export const areaLabel = (value) =>
  String(value ?? "")
    .replace(/\s*[·•・]\s*/g, " ")
    .trim();

export const motion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

export const coords = (r) =>
  Number.isFinite(r.lat) && Number.isFinite(r.lng) && Math.abs(r.lat) <= 90 && Math.abs(r.lng) <= 180;

export const restaurantKey = (r) => r.city + "|" + r.name;

export const getJSON = (path) =>
  fetch("./" + path).then((r) => {
    if (!r.ok) throw Error("HTTP " + r.status);
    return r.json();
  });

/** 照片分片按需加载并缓存（同一分片只请求一次） */
const shards = new Map();
export function shard(n) {
  if (!shards.has(n)) {
    shards.set(
      n,
      getJSON("photos-" + n + ".json").catch((e) => {
        shards.delete(n);
        throw e;
      }),
    );
  }
  return shards.get(n);
}

/** 构建版 data.json 的 photo 是 photos/<hash>.jpg；源码版是 ""（走分片）或 null（无图） */
export const directPhoto = (r) =>
  typeof r.photo === "string" && /^(?:photos\/[^?#]+|data:image\/(?:jpeg|png|webp);base64,)/.test(r.photo)
    ? r.photo
    : null;

export function normalizeRows(data) {
  if (!Array.isArray(data)) throw Error("invalid data");
  return data.map((r, i) => ({
    ...r,
    /* 界面以 id 做选中/标记键（Space 版是数据库 id，静态版用行序） */
    id: r.id ?? i,
    area: r.area ?? "",
    cuisine: r.cuisine ?? "",
    signature: r.signature ?? "",
    description: r.description ?? "",
    address: r.address ?? "",
    mentions: r.mentions ?? 1,
    lat: Number.isFinite(r.lat) ? r.lat : null,
    lng: Number.isFinite(r.lng) ? r.lng : null,
    sources: Array.isArray(r.sources) ? r.sources : [],
    recommenders: (Array.isArray(r.recommenders) ? r.recommenders : []).map((rec) => ({
      name: rec.name ?? "",
      username: rec.username ?? "",
      text: rec.text ?? "",
      source: rec.source ?? "",
      via: rec.via ?? "post",
      likes: rec.likes ?? 0,
    })),
  }));
}

export function downloadRows(all) {
  const today = new Date().toISOString().slice(0, 10);
  const lines = [
    "# 脆饭地图 · 餐厅列表",
    "",
    `更新：${today} · 共 ${all.length} 家 · 来源：Threads 脆饭/脆糕帖子与评论区推荐，推荐语为推荐人原文`,
    "",
  ];
  const cities = [...CITY_ORDER, ...new Set(all.map((r) => r.city).filter((c) => !CITY_ORDER.includes(c)))];
  for (const city of cities) {
    const inCity = all.filter((r) => r.city === city);
    if (!inCity.length) continue;
    lines.push(`## ${city}（${inCity.length}）`, "");
    for (const cuisine of [...new Set(inCity.map((r) => r.cuisine || "其他"))]) {
      lines.push(`### ${cuisine}`, "");
      for (const r of inCity.filter((x) => (x.cuisine || "其他") === cuisine)) {
        const area = r.area ? `（${r.area}）` : "";
        const sig = r.signature ? ` · 招牌：${r.signature}` : "";
        lines.push(
          `- **${r.name}**${area} · 提及 ${r.mentions} 次${sig} · ${r.description}（来源：Threads 推荐帖 ${r.sources.length} 篇）`,
        );
        for (const rec of r.recommenders) {
          lines.push(`  > @${rec.username}${rec.text ? `：${rec.text.replace(/\n/g, " ")}` : ""}`);
        }
      }
      lines.push("");
    }
  }
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "脆饭地图.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
