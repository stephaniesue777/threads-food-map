import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import {RestaurantLinks} from './links.jsx';
import {areaLabel,category,mappable,exact,restaurantKey} from './data.js';
let plugin;
function loadClusters(){
  if(!plugin){window.L=L;plugin=import('leaflet.markercluster').catch(()=>null)}
  return plugin;
}
function pinIcon(){
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("class","icon");svg.setAttribute("aria-hidden","true");const use=document.createElementNS("http://www.w3.org/2000/svg","use");
  use.setAttribute("href","#i-pin");svg.append(use);return L.divIcon({html:svg,className:"map-pin",iconSize:[32,32],iconAnchor:[16,16],popupAnchor:[0,-16]});
}
export default function MapView({list,focus,onPin}){
  const host=useRef(null),mapRef=useRef(null),clusterRef=useRef(null),markers=useRef(new Map());
  const [ready,setReady]=useState(false),[error,setError]=useState(false),[popups,setPopups]=useState([]);
  const pinned=list.filter(mappable).length;
  useEffect(()=>{
    let live=true;let map;
    loadClusters().then(()=>{
      if(!live||!host.current)return;
      try{map=L.map(host.current,{scrollWheelZoom:false}).setView([20,0],2);mapRef.current=map;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19}).addTo(map);
      setReady(true);requestAnimationFrame(()=>map.invalidateSize());}catch{setError(true)}
    });
    return()=>{live=false;map?.remove();mapRef.current=null;clusterRef.current=null;markers.current.clear()};
  },[]);
  useEffect(()=>{
    const map=mapRef.current;if(!ready||!map)return;
    const cluster=typeof L.markerClusterGroup==="function"?L.markerClusterGroup({chunkedLoading:false,showCoverageOnHover:false,iconCreateFunction:c=>L.divIcon({html:`<span class="cluster-count">${c.getChildCount()}</span>`,className:"cluster-dot",iconSize:[38,38],iconAnchor:[19,19]})}):L.layerGroup();
    cluster.addTo(map);clusterRef.current=cluster;
    const items=[],entries=new Map(),positions=[];
    for(const [i,r] of list.entries()){
      if(!mappable(r))continue;
      const key=restaurantKey(r),node=document.createElement("div");
      const marker=L.marker([r.lat,r.lng],{opacity:exact(r)?1:.72,icon:pinIcon(),title:r.name,alt:r.name}).bindPopup(node,{maxWidth:260,autoPanPadding:[16,16]});
      marker.on("click",()=>onPin(i));cluster.addLayer(marker);entries.set(key,marker);items.push({key,node,r});positions.push([r.lat,r.lng]);
    }
    markers.current=entries;setPopups(items);
    if(positions.length)map.fitBounds(L.latLngBounds(positions).pad(.08),{maxZoom:15,animate:false});else map.setView([20,0],2);
    requestAnimationFrame(()=>map.invalidateSize());
    return()=>{if(map.hasLayer(cluster))map.removeLayer(cluster);markers.current.clear()};
  },[list,ready,onPin]);
  useEffect(()=>{
    if(!ready||!focus)return;const map=mapRef.current,marker=markers.current.get(focus.key),cluster=clusterRef.current;if(!map||!marker)return;
    map.setView(marker.getLatLng(),Math.max(map.getZoom(),14));
    if(typeof cluster?.zoomToShowLayer==="function")cluster.zoomToShowLayer(marker,()=>marker.openPopup());else marker.openPopup();
  },[focus,ready,list]);
  return <><div id="map" ref={host} className={error?"":"on"} aria-label="地图"/><p className="mapnote">{error?"地图暂时打不开，下面的列表照常可用。":!ready?"正在加载地图…":(pinned<list.length?`${pinned} 家有地图位置，${list.length-pinned} 家暂未确认。 `:"")+"未核实的位置仅供参考，请按店名导航。"}</p>{popups.map(({key,node,r})=>createPortal(<div className="map-popup"><h3>{r.name}</h3><div className="map-meta"><span>{areaLabel(r.area)||r.city}</span><span>{category(r)}</span></div>{!exact(r)&&<p className="map-uncertain">位置未确认</p>}<RestaurantLinks restaurant={r} className="map-links"/></div>,node,key))}</>
}
