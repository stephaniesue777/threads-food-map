import React, {useState,useEffect,useMemo,useRef,useCallback,lazy,Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {Icon,IconDefs} from './icons.jsx';
import {RestaurantLinks} from './links.jsx';
import {CITY_ORDER,CAKE,category,norm,areaLabel,motion,mappable,restaurantKey,getJSON,normalizeRows,shard,downloadRows} from './data.js';
import './styles.css';
const MapView=lazy(()=>import('./MapView.jsx'));
const safePhoto=src=>typeof src==="string"&&/^(?:photos\/[^?#]+|data:image\/(?:jpeg|png|webp);base64,)/.test(src);
function RestaurantCard({r,i,city,photoIndex,onFocus}){
  const key=restaurantKey(r),entry=photoIndex[key],direct=safePhoto(r.photo)?r.photo:null;
  const [shardPhoto,setShardPhoto]=useState(null),[failed,setFailed]=useState(false),[open,setOpen]=useState(false),[truncated,setTruncated]=useState(false);
  const photoRef=useRef(null),descRef=useRef(null);
  useEffect(()=>{setFailed(false);setShardPhoto(null);if(direct||!entry)return;let live=true;let observer;const load=()=>{observer?.disconnect();shard(entry).then(data=>{if(live&&safePhoto(data[key]))setShardPhoto(data[key]);else if(live)setFailed(true)}).catch(()=>{if(live)setFailed(true)})};if("IntersectionObserver" in window){observer=new IntersectionObserver(items=>{if(items.some(x=>x.isIntersecting))load()},{rootMargin:"240px"});observer.observe(photoRef.current)}else load();return()=>{live=false;observer?.disconnect()}},[key,entry,direct]);
  const src=failed?null:direct||shardPhoto,hasPhoto=!failed&&Boolean(src||entry);
  useEffect(()=>{const el=descRef.current;if(!el||open)return;const check=()=>setTruncated(el.scrollHeight>el.clientHeight+1);check();const obs=new ResizeObserver(check);obs.observe(el);return()=>obs.disconnect()},[open,r.description,hasPhoto]);
  const meta=[city==="全部"||city==="脆糕"?r.city:null,areaLabel(r.area)||"区域未确认",category(r)].filter(Boolean);
  const legacy=r.count_status==="legacy_unverified"||r.verified_mentions==null;
  return <article className={'card food-card'+(hasPhoto?'':' no-photo')} id={'card-'+i}>
    <button ref={photoRef} type="button" className="ph ph-empty" aria-label={(mappable(r)?"在地图上查看":"位置未确认")+" "+r.name} disabled={!mappable(r)} onClick={()=>onFocus(r)}>
      {src?<img src={src} alt={r.name+" 实拍"} loading="lazy" decoding="async" onError={()=>setFailed(true)}/>:<><span className="ini serif">{r.name.slice(0,1)}</span><span className="cu">{category(r)}</span></>}
    </button>
    <div className="card-main">
      <h2 className="serif">{r.name}</h2>
      <div className="card-meta">
        <p className="meta">{meta.map((v,j)=><span key={j}>{v}</span>)}</p>
        <span className="mentions" title={legacy?"历史提及，尚未逐条复核；并非点赞数":"已核对的提及；并非点赞数"}><Icon name="heart"/><span>{legacy?"历史提及":"提及"}</span><strong>{r.mentions}</strong><span>次</span></span>
      </div>
      {r.signature&&<p className="sig"><span>招牌</span>{r.signature}</p>}
    </div>
    <div className="detail">{r.description&&<p ref={descRef} className={'desc'+(open?' open':'')} id={'desc-'+i}>{r.description}</p>}{(open||truncated)&&<button type="button" className="more btn btn-ghost" aria-expanded={open} aria-controls={'desc-'+i} onClick={()=>setOpen(x=>!x)}><span>{open?"收起":"展开"}</span><Icon name="chevron-down"/></button>}</div>
    <RestaurantLinks restaurant={r}/>
  </article>
}
function Filters({all,city,setCity,cuisine,setCuisine,options,sort,setSort,query,setQuery}){
  const nav=useRef(null);const composing=useRef(false);const [input,setInput]=useState(query);
  useEffect(()=>{if(!composing.current)setInput(query)},[query]);
  const counts=useMemo(()=>{let o={};for(const r of all)o[r.city]=(o[r.city]||0)+1;return o},[all]);
  const cake=all.filter(r=>category(r)===CAKE).length;
  const tabs=["全部","脆糕",...CITY_ORDER.filter(c=>counts[c]),...Object.keys(counts).filter(c=>!CITY_ORDER.includes(c))];
  useEffect(()=>{const n=nav.current,a=n?.querySelector('[aria-pressed="true"]');if(a&&a.getBoundingClientRect().right>n.getBoundingClientRect().right)n.scrollLeft+=a.getBoundingClientRect().right-n.getBoundingClientRect().right+12},[all.length,city]);
  const hiddenCuisine=city==="脆糕"||options.length<=1;
  return <div className="filters">
    <div className="search input"><Icon name="search"/><input id="q" type="search" autoComplete="off" placeholder="搜店名、菜名或区域" aria-label="搜店名、菜名或区域" value={input} onCompositionStart={()=>composing.current=true} onCompositionEnd={e=>{composing.current=false;setInput(e.currentTarget.value);setQuery(e.currentTarget.value)}} onChange={e=>{setInput(e.target.value);if(!composing.current)setQuery(e.target.value)}}/>{input&&<button type="button" className="btn btn-ghost btn-square" aria-label="清除搜索" onClick={()=>{setInput("");setQuery("")}}><Icon name="x"/></button>}</div>
    <nav ref={nav} className="tabs tabs-border" id="tabs" aria-label="城市">{tabs.map(c=><button type="button" key={c} className={'tab'+(city===c?' tab-active':'')} aria-pressed={city===c} onClick={()=>{setCity(c);if(window.scrollY>320)window.scrollTo({top:0,behavior:motion()})}}><span className="lbl">{c}<span className="n">{c==="全部"?all.length:c==="脆糕"?cake:counts[c]}</span></span></button>)}</nav>
    <div className="filter-options" style={{justifyContent:hiddenCuisine?"flex-end":"space-between"}}><label className="control-label" hidden={hiddenCuisine}><Icon name="filter"/><select id="cuisine-select" className="select select-ghost" value={cuisine} aria-label="菜系筛选" onChange={e=>setCuisine(e.target.value)}><option value="全部">全部菜系</option>{options.map(c=><option key={c} value={c}>{c}</option>)}</select></label><label className="control-label"><Icon name="sort"/><select id="sort" className="select select-ghost" value={sort} aria-label="排序" onChange={e=>setSort(e.target.value)}><option value="mentions">提及次数</option><option value="name">店名</option></select></label></div>
  </div>
}
class MapBoundary extends React.Component{state={failed:false};static getDerivedStateFromError(){return {failed:true}}render(){return this.state.failed?<p className="mapnote">地图暂时打不开，下面的列表照常可用。</p>:this.props.children}}
function App(){
  const [all,setAll]=useState([]),[status,setStatus]=useState("loading"),[photoIndex,setPhotoIndex]=useState({});
  const [city,setCity]=useState("上海"),[cuisine,setCuisine]=useState("全部"),[sort,setSort]=useState("mentions"),[query,setQuery]=useState(""),[view,setView]=useState("list"),[pageSize,setPageSize]=useState(24),[focus,setFocus]=useState(null),[scrollRequest,setScrollRequest]=useState(null);
  useEffect(()=>{let live=true;getJSON("data.json").then(normalizeRows).then(r=>{if(live){setAll(r);setStatus("ready")}}).catch(()=>{if(live)setStatus("error")});getJSON("photo-index.json").then(i=>{if(live)setPhotoIndex(i)}).catch(()=>{});return()=>{live=false}},[]);
  const inCity=useMemo(()=>city==="全部"?all:city==="脆糕"?all.filter(r=>category(r)===CAKE):all.filter(r=>r.city===city),[all,city]);
  const options=useMemo(()=>{const m=new Map();for(const r of inCity)if(r.cuisine)m.set(category(r),(m.get(category(r))||0)+1);return [...m].sort((a,b)=>b[1]-a[1]).map(([c])=>c)},[inCity]);
  const list=useMemo(()=>{const q=query.trim().split(/\s+/).filter(Boolean).map(norm);return inCity.filter(r=>(cuisine==="全部"||category(r)===cuisine)&&q.every(t=>norm([r.name,r.signature,r.cuisine,category(r),r.area,r.city,r.description,r.address].join(" ")).includes(t))).sort((a,b)=>sort==="name"?a.name.localeCompare(b.name,"zh-CN"):(b.mentions||0)-(a.mentions||0))},[inCity,cuisine,query,sort]);
  const reset=(fn,value)=>{fn(value);setPageSize(24);setFocus(null)};
  const onFocus=useCallback(r=>{setView("map");setFocus({key:restaurantKey(r)});window.scrollTo({top:0,behavior:motion()})},[]);
  const onPin=useCallback(i=>{setPageSize(n=>Math.max(n,Math.ceil((i+1)/24)*24));setScrollRequest({i})},[]);
  useEffect(()=>{if(scrollRequest){document.getElementById("card-"+scrollRequest.i)?.scrollIntoView({behavior:motion(),block:"center"});setScrollRequest(null)}},[scrollRequest,pageSize]);
  return <><IconDefs/><main>
    <header><div><h1 className="serif">脆饭地图</h1><p className="sub">{status==="ready"?all.length+" 家餐厅":"Threads 餐厅推荐"}</p></div><div className="seg join" role="group" aria-label="视图切换">{[["list","列表"],["map","地图"]].map(([v,label])=><button type="button" className="btn btn-ghost join-item" key={v} id={'v-'+v} aria-pressed={view===v} onClick={()=>{setView(v);setFocus(null)}}><Icon name={v}/><span>{label}</span></button>)}</div></header>
    <Filters all={all} city={city} setCity={c=>{setCuisine("全部");reset(setCity,c)}} cuisine={cuisine} setCuisine={c=>reset(setCuisine,c)} options={options} sort={sort} setSort={s=>reset(setSort,s)} query={query} setQuery={q=>reset(setQuery,q)}/>
    <p className="count" aria-live="polite">{status==="loading"?"正在加载餐厅…":status==="error"?"没能加载餐厅列表，刷新试试。":`${city} ${list.length} 家`}</p>
    {view==="map"&&<MapBoundary><Suspense fallback={<p className="mapnote">正在加载地图…</p>}><MapView list={list} focus={focus} onPin={onPin}/></Suspense></MapBoundary>}
    <section className="grid" id="grid" aria-label="餐厅列表">{status==="loading"?[0,1,2].map(n=><div key={n} className="skeleton"/>):list.slice(0,pageSize).map((r,i)=><RestaurantCard key={restaurantKey(r)+"|"+i} r={r} i={i} city={city} photoIndex={photoIndex} onFocus={onFocus}/>)}</section>
    {list.length>pageSize&&<button className="btn btn-outline" id="load-more" onClick={()=>setPageSize(n=>n+24)}>加载更多（{Math.min(pageSize,list.length)}/{list.length}）<Icon name="chevron-down"/></button>}
    {status==="ready"&&!list.length&&<div className="empty"><Icon name="search"/><p className="t serif">没有找到餐厅</p><p>换个筛选条件，或清空搜索。</p></div>}
    <footer><button className="btn btn-ghost" id="dl" disabled={status!=="ready"} onClick={()=>downloadRows(all)}><Icon name="download"/>下载餐厅列表</button></footer>
  </main></>
}
createRoot(document.getElementById('root')).render(<App/>);
