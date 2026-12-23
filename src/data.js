export const CITY_ORDER = ["北京","上海","杭州","成都","广州","郑州","大连","纽约","首尔","东京","加州湾区"];
export const CAKE = "面包甜品";
const aliases = {"泰国菜":"泰餐","泰菜":"泰餐","上海菜":"本帮菜","韩式":"韩餐","甜品":"面包甜品","糖水甜品":"面包甜品","粤菜酒家":"粤菜","奶茶/茶饮":"茶饮"};
export const category = r => aliases[r.cuisine] || r.cuisine;
export const norm = v => String(v ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g,"");
export const areaLabel = value => String(value ?? "").replace(/\s*[·•・]\s*/g," ").trim();
export const motion = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
export const coords = r => Number.isFinite(r.lat) && Number.isFinite(r.lng) && Math.abs(r.lat)<=90 && Math.abs(r.lng)<=180;
export const exact = r => coords(r) && r.precision === "exact";
export const mappable = r => coords(r) && r.precision !== "city" && r.location_review !== "shared_unlabelled_coordinates";
export const restaurantKey = r => r.city+"|"+r.name;
export const getJSON = path => fetch('./'+path).then(r=>{if(!r.ok)throw Error("HTTP "+r.status);return r.json()});
const shards = new Map();
export function shard(n){if(!shards.has(n))shards.set(n,getJSON("photos-"+n+".json").catch(e=>{shards.delete(n);throw e}));return shards.get(n)}
export function normalizeRows(data){
  if(!Array.isArray(data))throw Error("invalid data");
  const counts=new Map();
  for(const r of data)if(coords(r)){const k=[r.city,r.lat,r.lng].join("|");counts.set(k,(counts.get(k)||0)+1)}
  return data.map(r=>!r.precision&&coords(r)&&!r.area&&!r.address&&counts.get([r.city,r.lat,r.lng].join("|"))>1?{...r,location_review:"shared_unlabelled_coordinates"}:r);
}
export function downloadRows(all){
  const lines=["# 脆饭地图餐厅列表","",`共 ${all.length} 家，来源：Threads 脆饭/脆糕帖子与评论区推荐`,""];
  for(const c of [...new Set([...CITY_ORDER,...all.map(r=>r.city)])]){
    const inC=all.filter(r=>r.city===c);if(!inC.length)continue;
    lines.push(`## ${c}（${inC.length}）`,"");
    for(const cu of [...new Set(inC.map(r=>r.cuisine||"其他"))]){
      lines.push(`### ${cu}`,"");
      for(const r of inC.filter(x=>(x.cuisine||"其他")===cu))lines.push(`- **${r.name}**${r.area?`（${r.area}）`:""}，提及 ${r.mentions} 次${r.signature?`，招牌：${r.signature}`:""}，${r.description}（来源：Threads 推荐帖 ${(r.sources||[]).length} 篇）`);
      lines.push("");
    }
  }
  const url=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/markdown;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="脆饭地图.md";link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
