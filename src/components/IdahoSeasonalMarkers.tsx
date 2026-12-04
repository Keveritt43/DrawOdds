'use client';
import {useEffect,useState} from 'react';
import type {Map as MapLibreMap,GeoJSONSource} from 'maplibre-gl';
import {onStyleReady} from '@/lib/basemap';
import {idahoMonthDay,mvumVehicleStatus} from '@/lib/mvumSeason';
const source='idaho-seasonal-closures',icon='idaho-seasonal-x',layers=['idaho-closed-roads','idaho-closed-trails'];
const full=['passengervehicle','highclearancevehicle'];

/** MVUM dates describe designated motorized use, not live gates, weather, or temporary orders. */
export function IdahoSeasonalMarkers({map,unit,open,roads,trails}:{map:MapLibreMap|null;unit:string;open:boolean;roads:boolean;trails:boolean}) {
 const [ready,setReady]=useState(false),[error,setError]=useState(false);
 useEffect(()=>{
  if(!map||!open)return;
  let cancelled=false,timer:ReturnType<typeof setInterval>|undefined;
  onStyleReady(map,()=>{
   if(cancelled)return;
   try {
    const canvas=document.createElement('canvas');canvas.width=20;canvas.height=20;
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
    const draw=()=>{ctx.beginPath();ctx.moveTo(4,4);ctx.lineTo(16,16);ctx.moveTo(16,4);ctx.lineTo(4,16);ctx.stroke();};
    ctx.lineCap='round';ctx.strokeStyle='#fff';ctx.lineWidth=5;draw();ctx.strokeStyle='#be0018';ctx.lineWidth=3;draw();
    if(!map.hasImage(icon))map.addImage(icon,ctx.getImageData(0,0,20,20),{pixelRatio:2});
    map.addSource(source,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
    for(const [id,group] of [[layers[0],'roads'],[layers[1],'trails']])map.addLayer({id,type:'symbol',source,filter:['==',['get','season_group'],group],layout:{'symbol-placement':'line','symbol-spacing':65,'icon-image':icon,'icon-allow-overlap':true,'icon-ignore-placement':true,visibility:'none'}},'units-line');
    setReady(true);setError(false);
    fetch(`/idaho-access/${unit}.geojson`).then(r=>{if(!r.ok)throw Error('Failed to load');return r.json();}).then(data=>{
     if(cancelled)return;
     const features=(data.features as GeoJSON.Feature[]).filter(f=>f.properties?.kind==='fs_road'||f.properties?.kind==='fs_trail');
     let lastDate='';
     const refresh=()=>{
      if(cancelled)return;
      const [month,day]=idahoMonthDay(new Date()),key=`${month}/${day}`;if(key===lastDate)return;lastDate=key;
      const closed=features.flatMap(f=>{
       const p=f.properties??{};
       const isRoad=p.kind==='fs_road'||full.some(k=>String(p[k]??'').toLowerCase()==='open');
       const classes=isRoad?full:['motorcycle','atv'];
       return mvumVehicleStatus(p,classes,month,day)==='closed'?[{...f,properties:{...p,season_group:isRoad?'roads':'trails'}}]:[];
      });
      (map.getSource(source) as GeoJSONSource|undefined)?.setData({type:'FeatureCollection',features:closed});
      for(const id of layers)if(map.getLayer(id))map.moveLayer(id,'units-line');
     };
     refresh();timer=setInterval(refresh,60000);
    }).catch(()=>{if(!cancelled)setError(true);});
   } catch {setError(true);}
  });
  return()=>{cancelled=true;if(timer)clearInterval(timer);setReady(false);for(const id of layers)if(map.getLayer(id))map.removeLayer(id);if(map.getSource(source))map.removeSource(source);if(map.hasImage(icon))map.removeImage(icon);};
 },[map,unit,open]);
 useEffect(()=>{if(!map||!ready)return;for(const [id,visible] of [[layers[0],roads],[layers[1],trails]] as [string,boolean][])if(map.getLayer(id))map.setLayoutProperty(id,'visibility',visible?'visible':'none');},[map,ready,roads,trails]);
 return error?<p role="status">Seasonal closure markers could not be loaded. Check the current agency map.</p>:null;
}
