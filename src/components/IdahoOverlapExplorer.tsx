'use client';
import {useRemoteDistance} from './useRemoteDistance';
import {roadMiles,rowAcres,type RoadMiles} from '@/lib/remoteDistance';
import { SavedMapViews } from './SavedMapViews';
import {hasRoadTerrain, RoadTerrainKey, RoadTerrainLayer, roadTerrainLayerId} from './RoadTerrainLayer';
import { IdahoConditionsAge } from './IdahoConditionsAge';
import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import grids from '../../data/id-fire-grid.json';
import { idConditionsUnit } from '@/lib/idConditions';
import { onStyleReady } from '@/lib/basemap';
import { FIRE_PERIODS, firePeriodsFor, type IdahoFirePeriod } from '@/lib/idFire';
import { idTerrainCategory, type OverlapOptions } from '@/lib/idFireMask';
import { FIRE_BANDS } from './IdahoConditionsCharts';
import { readExplorerView, writeExplorerView, type ExplorerView } from '@/lib/idExplorerView';
import { explorerGrid } from '@/lib/explorerGrid';
import visualMeta from '../../data/id-visual-meta.json';
import coMeta from '../../data/co-terrain-meta.json';
import wyMeta from '../../data/wy-terrain-meta.json';
import mtMeta from '../../data/mt-terrain-meta.json';
import nmMeta from '../../data/nm-terrain-meta.json';
import azMeta from '../../data/az-terrain-meta.json';
import orMeta from '../../data/or-terrain-meta.json';
import nvMeta from '../../data/nv-terrain-meta.json';
import utMeta from '../../data/ut-terrain-meta.json';
import waMeta from '../../data/wa-terrain-meta.json';

export type ExplorerGrid={corners:number[][];width:number;height:number;pngSha256:string;resolutionM?:number};
type Pixels={data:Uint8ClampedArray;width:number;height:number};
type Weather={drought:GeoJSON.FeatureCollection;station:{longitude:number;latitude:number}|null;snow?:{station:string;distance:number;current:{date:string;swe:number;percent:number|null}|null}|null};
const gridByUnit=grids as Record<string,ExplorerGrid>;
const EMPTY:GeoJSON.FeatureCollection={type:'FeatureCollection',features:[]};
const snowLegend=[['0.04–0.20','#80a5c0'],['0.20–0.39','#5f7eb5'],['0.39–0.98','#4448ab'],['0.98–2','#462ca7'],['2–3.9','#501490'],['3.9–5.9','#8722a4'],['5.9–9.8','#9b3394'],['9.8–20','#bd589a'],['20–30','#bd7290'],['30–39','#c38e96'],['39–79','#b39e99']];
const droughtLegend=[['D0 · Abnormally dry','#ffff00'],['D1 · Moderate','#fcd37f'],['D2 · Severe','#ffaa00'],['D3 · Extreme','#e60000'],['D4 · Exceptional','#730000']];
const terrainColors:Record<number,string>={1:'#35d5f0',2:'#bc85ff',3:'#397fff',4:'#ff72ba',5:'#5de4c0',6:'#e7afff',7:'#ffffff',8:'#35d5f0'};
const terrainLabels:Record<number,string>={1:'Remote',2:'Above 9,000 ft',3:'Remote + above 9,000 ft',4:'Steep',5:'Remote + steep',6:'Above 9,000 ft + steep',7:'All three conditions',8:'Selected fire period'};

/** One unit at a time. Fire, drought and a real station are independent dated overlays. */
export function IdahoOverlapExplorer({unit,sharedMap,open,onOpenChange,state='ID',gridOverride}:{unit:string;sharedMap:maplibregl.Map|null;open:boolean;onOpenChange:(open:boolean)=>void;state?:'ID'|'CO'|'WY'|'MT'|'NM'|'AZ'|'OR'|'NV'|'UT'|'WA';gridOverride?:ExplorerGrid}) {
 const grid=explorerGrid(state,unit,gridByUnit,gridOverride),map=useRef<maplibregl.Map|null>(null);
 const [ready,setReady]=useState(false),[pixels,setPixels]=useState<Pixels|null>(null),[weather,setWeather]=useState<Weather|null>(null),[error,setError]=useState(''),[matched,setMatched]=useState<number|null>(null);
 const [showFire,setShowFire]=useState(true),[showDrought,setShowDrought]=useState(false),[showSnow,setShowSnow]=useState(false),[showSnowpack,setShowSnowpack]=useState(false);
 const [snowTime,setSnowTime]=useState<string|null>(null),[snowError,setSnowError]=useState(false);
 const [options,setOptions]=useState<OverlapOptions>({remote:false,high:false,steep:false,fire:'none',matchAll:false});
 const checking=!!options.accessCheck;
 const custom=!checking&&options.remote&&!!options.roadMiles;
 const distance=useRemoteDistance(sharedMap,state,grid,open&&(custom||(checking&&!!pixels)),custom&&!!options.seasonalRoads,checking?pixels?.data:undefined);
 const [area,setArea]=useState<{remote:number;total:number}|null>(null);
 const [saved,setSaved]=useState(false),[message,setMessage]=useState(''),[shareLink,setShareLink]=useState('');
 const applyView=(v:ExplorerView)=>{setShowFire(v.fire);setShowDrought(v.drought);setShowSnowpack(v.snowpack);setShowSnow(v.station);setOptions(v.terrain);};
 const view:ExplorerView={fire:showFire,drought:showDrought,snowpack:showSnowpack,station:showSnow,terrain:options};
 // A native <details> can open before React attaches its toggle handler.
 const panel=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{const v=readExplorerView(window.location.search);if(v){applyView(v);onOpenChange(true);}else if(panel.current?.open||window.location.hash==='#terrain-overlap'||new URLSearchParams(window.location.search).has('view'))onOpenChange(true);try{setSaved(!!localStorage.getItem(`${state.toLowerCase()}-explorer:`+unit));}catch{setSaved(false);}},[unit,state,onOpenChange]);
 const loadView=()=>{try{const v=readExplorerView(localStorage.getItem(`${state.toLowerCase()}-explorer:`+unit)??'');if(!v)throw Error();applyView(v);setMessage('Saved view restored.');}catch{setMessage('Saved view is unavailable.');}};
 const shareView=async()=>{const u=new URL(window.location.href);u.searchParams.delete('view');u.searchParams.delete('editView');for(const name of ['accessCheck','roadMiles','seasonalRoads'])u.searchParams.delete(name);const current=new URLSearchParams(writeExplorerView(view));for(const [key,value] of current)u.searchParams.set(key,value);u.hash='terrain-overlap';const link=u.toString();setShareLink(link);try{await navigator.clipboard.writeText(link);setMessage('Link copied.');}catch{setMessage('Copy the link below to share this view.');}};
 const hasTerrain=options.remote||options.high||options.steep||options.fire!=='none';
 const snow=state==='ID'?idConditionsUnit(unit)?.snow:weather?.snow;
 const areaName=state==='WY'?`Hunt Area ${unit.slice(1)}`:state==='MT'?`District ${unit.replace(/^A/,'')}`:state==='UT'?`Boundary ${unit}`:state==='OR'&&unit.includes('-')?`Hunt Area ${unit}`:state==='WA'&&!/^\d/.test(unit)?`Area ${unit}`:`Unit ${unit}`;
 const prefix=({ID:'idaho',CO:'colorado',WY:'wyoming',MT:'montana',NM:'newmexico',AZ:'arizona',OR:'oregon',NV:'nevada',UT:'utah',WA:'washington'} as const)[state];
 const meta=({ID:visualMeta,CO:coMeta,WY:wyMeta,MT:mtMeta,NM:nmMeta,AZ:azMeta,OR:orMeta,NV:nvMeta,UT:utMeta,WA:waMeta} as const)[state];
 const year=Number(meta.snapshot.slice(0,4));
 const periods=state!=='ID'?firePeriodsFor(year):FIRE_PERIODS;
 const bands=state!=='ID'?[{id:'4',label:`${year} · snapshot year`,color:'#db302f'},{id:'3',label:`${year-4}–${year-1} · 1–4 years`,color:'#f18b1c'},{id:'2',label:`${year-10}–${year-5} · 5–10 years`,color:'#2ca759'},{id:'1',label:`2010–${year-11} · 11+ years`,color:'#edcc38'}]:FIRE_BANDS;
 useEffect(()=>{
  if(!open||!grid||!sharedMap)return;
  setMatched(null);setError('');let cancelled=false;
  const m=sharedMap;
  map.current=m;
  const onError=(e:maplibregl.ErrorEvent)=>{const id=(e as {sourceId?:string}).sourceId;if(id==='noaa-snow')setSnowError(true);if(id==='wildfire')setError('The wildfire map layer is unavailable.');};
  onStyleReady(m,()=>{
   if(cancelled)return;
   m.addSource('noaa-snow',{type:'raster',tiles:['https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image&layers=show:7'],tileSize:256,attribution:'Snow: NOAA NOHRSC'});
   m.addLayer({id:'noaa-snow-layer',type:'raster',source:'noaa-snow',layout:{visibility:'none'},paint:{'raster-opacity':0.78,'raster-fade-duration':0}},'units-line');
   m.on('error',onError);
   m.addSource('drought',{type:'geojson',data:EMPTY});
   m.addLayer({id:'drought-fill',type:'fill',source:'drought',layout:{visibility:'none'},paint:{'fill-color':['match',['get','level'],0,'#ffff00',1,'#fcd37f',2,'#ffaa00',3,'#e60000',4,'#730000','#999'],'fill-opacity':0.38}},'units-line');
   m.addLayer({id:'drought-outline',type:'line',source:'drought',layout:{visibility:'none'},paint:{'line-color':['match',['get','level'],0,'#c7a900',1,'#df9d2a',2,'#e87900',3,'#c10000',4,'#730000','#999'],'line-width':1.2,'line-opacity':0.8}},'units-line');
   m.addSource('wildfire',{type:'image',url:`/${prefix}-visual/${encodeURIComponent(unit)}.png`,coordinates:grid.corners as [[number,number],[number,number],[number,number],[number,number]]});
   m.addLayer({id:'wildfire-fill',type:'raster',source:'wildfire',paint:{'raster-opacity':0.85,'raster-fade-duration':0}},'units-line');
   m.addSource('snow-station',{type:'geojson',data:EMPTY});
   m.addLayer({id:'snow-station-circle',type:'circle',source:'snow-station',layout:{visibility:'none'},paint:{'circle-radius':8,'circle-color':['case',['==',['get','percent'],-1],'#777',['<',['get','percent'],80],'#ef7d25',['<=',['get','percent'],120],'#7bbbe0','#1461a5'],'circle-stroke-color':'#fff','circle-stroke-width':2}});
   m.addLayer({id:'snow-station-label',type:'symbol',source:'snow-station',layout:{visibility:'none','text-field':['get','label'],'text-font':['Noto Sans Regular'],'text-size':12,'text-offset':[0,1.3],'text-anchor':'top','text-allow-overlap':true},paint:{'text-color':'#fff','text-halo-color':'#222','text-halo-width':2}});
   setReady(true);
  });
  const img=new Image();img.onload=()=>{if(cancelled)return;try {const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('Canvas unavailable');ctx.drawImage(img,0,0);setPixels({data:ctx.getImageData(0,0,c.width,c.height).data,width:c.width,height:c.height});} catch {setError('Could not read this unit’s terrain data.');}};
  img.onerror=()=>{if(!cancelled)setError('Could not load this unit’s terrain data.');};img.src=`/${prefix}-fire/${encodeURIComponent(unit)}.png`;
  void fetch(`/${prefix}-visual/${encodeURIComponent(unit)}.json`).then(r=>{if(!r.ok)throw Error('Map data unavailable');return r.json() as Promise<Weather>;}).then(data=>{if(!cancelled)setWeather(data);}).catch(()=>{if(!cancelled)setError('Drought and snow station map data are unavailable.');});
  return ()=>{cancelled=true;setReady(false);setPixels(null);setWeather(null);map.current=null;m.off('error',onError);for(const id of ['qualifying','snow-station-label','snow-station-circle','wildfire-fill','drought-outline','drought-fill','noaa-snow-layer'])if(m.getLayer(id))m.removeLayer(id);for(const id of ['qualifying','snow-station','wildfire','drought','noaa-snow'])if(m.getSource(id))m.removeSource(id);};
 },[open,unit,grid,sharedMap,prefix]);
 useEffect(()=>{
  const m=map.current;if(!ready||!m)return;
  m.setLayoutProperty('wildfire-fill','visibility',showFire?'visible':'none');
  m.setLayoutProperty('noaa-snow-layer','visibility',showSnowpack?'visible':'none');
  for(const id of ['drought-fill','drought-outline'])m.setLayoutProperty(id,'visibility',showDrought?'visible':'none');
  for(const id of ['snow-station-circle','snow-station-label'])m.setLayoutProperty(id,'visibility',showSnow?'visible':'none');
  m.setPaintProperty('drought-fill','fill-opacity',showFire?0.28:0.48);
 },[ready,showFire,showDrought,showSnow,showSnowpack]);
 useEffect(()=>{
  if(!showSnowpack)return;let cancelled=false;setSnowTime(null);setSnowError(false);
  const url='https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer/6/query?where=1%3D1&outFields=idp_validtime&returnGeometry=false&f=json';
  void fetch(url,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('NOAA unavailable');return r.json();}).then(data=>{const ms=data?.features?.[0]?.attributes?.idp_validtime;if(typeof ms!=='number'||!Number.isFinite(ms))throw Error('No valid time');if(!cancelled)setSnowTime(new Date(ms).toUTCString());}).catch(()=>{if(!cancelled)setSnowError(true);});
  return ()=>{cancelled=true;};
 },[showSnowpack]);
 useEffect(()=>{
  const m=map.current;if(!ready||!m||!weather)return;
  (m.getSource('drought') as maplibregl.GeoJSONSource).setData(weather.drought);
  const station=weather.station,reading=snow?.current;
  const point:GeoJSON.FeatureCollection=station && snow ? {type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Point',coordinates:[station.longitude,station.latitude]},properties:{label:`${snow.station} · ${reading?.percent==null?'median unavailable':`${reading.percent}% of median`}`,percent:reading?.percent??-1}}]} : EMPTY;
  (m.getSource('snow-station') as maplibregl.GeoJSONSource).setData(point);
 },[ready,weather,snow]);
 useEffect(()=>{
  const m=map.current;if(!ready||!m||!weather?.station||!showSnow||!grid)return;
  const s=weather.station;m.fitBounds([[Math.min(grid.corners[3][0],s.longitude),Math.min(grid.corners[3][1],s.latitude)],[Math.max(grid.corners[1][0],s.longitude),Math.max(grid.corners[1][1],s.latitude)]],{padding:36,duration:400});
 },[ready,weather,showSnow,grid]);
 useEffect(()=>{
  const m=map.current;if(!ready||!pixels||!grid||!m)return;
  const existing=m.getLayer('qualifying');if((!checking&&!hasTerrain)||((checking||custom)&&!distance.bands)){if(existing)m.setLayoutProperty('qualifying','visibility','none');setMatched(null);setArea(null);return;}
  const canvas=document.createElement('canvas');canvas.width=pixels.width;canvas.height=pixels.height;const ctx=canvas.getContext('2d');if(!ctx){setError('Could not draw this unit’s terrain data.');return;}
  const result=ctx.createImageData(pixels.width,pixels.height);let count=0;
  let total=0,remote=0;
  const threshold=roadMiles.indexOf(options.roadMiles??1)+1;
  for(let y=0;y<pixels.height;y++){
   const acres=rowAcres(grid,y);
   for(let x=0;x<pixels.width;x++){
    const cell=y*pixels.width+x,i=cell*4;
    let flags=pixels.data[i];
    if(!(flags&1))continue;
    if(custom&&distance.bands)flags=(flags&~2)|(distance.bands[cell]>=threshold?2:0);
    total+=acres;
    if(checking&&distance.bands){
     const contact=distance.bands[cell]===1;
     if(!contact)remote+=acres;
     result.data.set(contact?[43,198,160,170]:[207,141,255,185],i);
     count++;
     continue;
    }
    if(flags&2)remote+=acres;
    const category=idTerrainCategory(flags,pixels.data[i+1],pixels.data[i+2],options);
    if(!category)continue;
    count++;
    const color=custom&&category===1?'#ffaa34':terrainColors[category];
    result.data[i]=parseInt(color.slice(1,3),16);
    result.data[i+1]=parseInt(color.slice(3,5),16);
    result.data[i+2]=parseInt(color.slice(5,7),16);
    result.data[i+3]=180;
   }
  }
  setArea(total?{remote,total}:null);
  setMatched(count);ctx.putImageData(result,0,0);const url=canvas.toDataURL('image/png');
  const source=m.getSource('qualifying') as maplibregl.ImageSource|undefined;
  if(source){source.updateImage({url,coordinates:grid.corners as [[number,number],[number,number],[number,number],[number,number]]});m.setLayoutProperty('qualifying','visibility','visible');}
  else {m.addSource('qualifying',{type:'image',url,coordinates:grid.corners as [[number,number],[number,number],[number,number],[number,number]]});m.addLayer({id:'qualifying',type:'raster',source:'qualifying',paint:{'raster-opacity':0.9,'raster-fade-duration':0,'raster-resampling':'nearest'}},m.getLayer(roadTerrainLayerId(unit))?roadTerrainLayerId(unit):'units-line');}
 },[ready,pixels,grid,options,hasTerrain,unit,custom,distance.bands,checking]);
 if(!grid)return <p className="small muted">The overlap map is not available for {areaName}.</p>;
 const selected=(options.remote?1:0)|(options.high?2:0)|(options.steep?4:0);
 const visibleCategories=selected ? Object.keys(terrainColors).map(Number).filter(n=>n<8 && (n&selected)===n && (!options.matchAll || n===selected)) : options.fire!=='none'?[8]:[];
 return <details ref={panel} id="terrain-overlap" open={open} onToggle={e=>{if(e.target===e.currentTarget)onOpenChange(e.currentTarget.open);}} style={{margin:'16px 0'}}>
  <summary className="explore-summary"><b>Explore terrain, wildfire and conditions</b></summary><IdahoConditionsAge droughtDate={meta.droughtDate} snapshot={meta.snapshot} includeAccessSites={state==='ID'} />
  <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'10px 0'}}><button type="button" className="btn small" onClick={shareView}>Share view</button></div>
  <SavedMapViews key={state+':'+unit} state={state} enabled={open} settings={view} onApply={applyView} legacyRestore={saved?loadView:undefined}/>
  {message && <p className="small" role="status">{message}</p>}{shareLink && <label className="small">Share link <input readOnly value={shareLink} onFocus={e=>e.currentTarget.select()} style={{width:'100%'}} /></label>}
  <details className="map-control-group">
   <summary>Map layers</summary>
   <div className="checks2" style={{display:'flex',flexWrap:'wrap',gap:12,margin:'8px 0'}}>
    <label><input type="checkbox" checked={showFire} onChange={e=>setShowFire(e.target.checked)}/> Wildfire age · mapped {meta.fireCoverage} (snapshot {meta.snapshot})</label>
    <label><input type="checkbox" checked={showDrought} onChange={e=>setShowDrought(e.target.checked)}/> Drought categories · {meta.droughtDate}</label>
    <label><input type="checkbox" checked={showSnowpack} onChange={e=>setShowSnowpack(e.target.checked)}/> Snowpack (NOAA model)</label>
    <label><input type="checkbox" checked={showSnow} onChange={e=>setShowSnow(e.target.checked)}/> Nearby snow station · {snow?.current?.date ?? 'no recent reading'}</label>
   </div>
   {showFire && <div className="small" aria-label="Wildfire age legend" style={{display:'flex',flexWrap:'wrap',gap:10,margin:'8px 0'}}>{bands.map(b=><span key={b.id}><span aria-hidden="true" style={{display:'inline-block',background:b.color,width:12,height:12,marginRight:4}}/>{b.label}</span>)}</div>}
   {showDrought && <div className="small" aria-label="Drought category legend" style={{display:'flex',flexWrap:'wrap',gap:10,margin:'8px 0'}}>{droughtLegend.map(([label,color])=><span key={label}><span aria-hidden="true" style={{display:'inline-block',background:color,width:12,height:12,marginRight:4}}/>{label}</span>)}</div>}
   {showSnowpack && <><p className="small muted">{snowError ? 'The NOAA layer or its timestamp is unavailable; check NOAA before relying on this layer.' : snowTime ? `Model valid: ${snowTime}.` : 'Checking model timestamp…'}</p><div className="small" aria-label="Modeled snow water equivalent legend in inches" style={{display:'flex',flexWrap:'wrap',gap:10,margin:'8px 0'}}>{snowLegend.map(([label,color])=><span key={label}><span aria-hidden="true" style={{display:'inline-block',background:color,width:12,height:12,marginRight:4}}/>{label} in</span>)}</div></>}
   {showSnow && <p className="small muted">{state!=='ID'&&!weather?'Station information is loading or unavailable.':snow ? `${snow.station} · ${snow.current ? `${snow.current.date}: ${snow.current.swe} in snow water equivalent${snow.current.percent===null?' (median unavailable)':` · ${snow.current.percent}% of the same-date 1991–2020 median`}`:'no recent reading'}. The dot is a station, not snow cover across the unit. Orange is below 80% of median, light blue is 80–120%, dark blue is above 120%, and gray means the median is unavailable.`:`No active ${state==='CO'?'Colorado':state==='WY'?'Wyoming':state==='MT'?'Montana':state==='NM'?'New Mexico':state==='AZ'?'Arizona':state==='OR'?'Oregon':state==='NV'?'Nevada':state==='UT'?'Utah':state==='WA'?'Washington':'Idaho'} snow station within 35 miles of the unit center.`}</p>}
  </details>
  <RoadTerrainLayer map={open&&ready?sharedMap:null} state={state} area={unit} corners={grid.corners} enabled={!checking&&options.remote&&!custom}/>
  <details className="map-control-group" open={checking}>
   <summary>Public land and road access</summary>
   <label style={{display:'flex',gap:8,minHeight:44,alignItems:'center'}}>
    <input type="checkbox" checked={checking} onChange={e=>setOptions({...options,accessCheck:e.target.checked})}/> Check public land for road connections
   </label>
   {checking&&<>
    <p className="small">This replaces terrain shading. Turn it off to restore your terrain selections.</p>
    {!distance.bands?(distance.failed?<p role="alert">Road coverage unavailable. <button type="button" onClick={distance.retry}>Retry</button></p>:<p role="status">Checking road connections…</p>):
     area?<div role="status" data-testid="road-contact">
      <div><span style={{color:'#2bc6a0'}}>■</span> Road mapped on patch · about {Math.round(area.total-area.remote).toLocaleString('en-US')} acres</div>
      <div><span style={{color:'#cf8dff'}}>■</span> No mapped road on patch · about {Math.round(area.remote).toLocaleString('en-US')} acres</div>
     </div>:<p>No mapped public land to check.</p>}
    <p className="small muted">Purple patches may be landlocked. Check easements, trails and access outside the unit. Green patches contain a mapped public vehicle route somewhere on connected public-managed ground. Neither color establishes legal access or a drivable approach.</p>
    <p className="small muted">About 100 m per cell. Side neighbors count, corners do not. Small gaps and crossings may be missed. Uses verified routes regardless of season or visible filters.</p>
   </>}
  </details>
  <details className="map-control-group">
   <summary>Find overlapping terrain</summary>
   {checking&&<p>Turn off the public land road check to show terrain shading.</p>}
   <fieldset disabled={checking} style={{border:0,padding:0,margin:0,minWidth:0}}>
   <div className="checks2" style={{display:'flex',flexWrap:'wrap',gap:12,margin:'8px 0'}}>
    <label><input type="checkbox" checked={options.remote} onChange={e=>setOptions({...options,remote:e.target.checked})}/> {custom?'Distance from verified roads':'More than 1 mile from mapped roads and motorized trails'}</label>
    <label><input type="checkbox" checked={options.high} onChange={e=>setOptions({...options,high:e.target.checked})}/> Above 9,000 feet</label>
    <label><input type="checkbox" checked={options.steep} onChange={e=>setOptions({...options,steep:e.target.checked})}/> Slope 20° or steeper</label>
   </div>
   {options.remote&&<div style={{margin:'8px 0'}}>
    <label>Road distance
     <select aria-label="Road distance" style={{width:'100%',minHeight:44}} value={options.roadMiles??'original'}
      onChange={e=>setOptions({...options,roadMiles:e.target.value==='original'?undefined:Number(e.target.value) as RoadMiles,seasonalRoads:false})}>
      <option value="original">1 mile · original + verified overlay</option>
      {roadMiles.map(m=><option key={m} value={m}>{m} {m===1?'mile':'miles'} · verified roads only</option>)}
     </select>
    </label>
    {custom&&<>
     <label style={{display:'flex',alignItems:'center',gap:8,minHeight:44}}>
      <input type="checkbox" checked={!!options.seasonalRoads} onChange={e=>setOptions({...options,seasonalRoads:e.target.checked})}/>
      Exclude Forest Service roads outside published vehicle dates{distance.day?' · '+distance.day:''}
     </label>
     <p className="small muted">Change Travel date under roads. Unknown schedules and overlapping routes still count. Gates and temporary orders do not change this estimate.</p>
     {!distance.bands&&(distance.failed?<p role="alert">Road distances unavailable. <button type="button" onClick={distance.retry}>Retry</button></p>:<p role="status">Calculating road distances…</p>)}
    </>}
    {!checking&&area&&(!custom||distance.bands)&&<div className="small" role="status" data-testid="remote-area">
     About {Math.round(area.remote).toLocaleString('en-US')} acres · {(100*area.remote/area.total).toFixed(1)}% of mapped public land
     <div className="muted">Beyond {options.roadMiles??1} {options.roadMiles&&options.roadMiles!==1?'miles':'mile'} from {custom?'verified vehicle routes':'mapped roads and motorized trails'}, before other terrain filters. Straight-line estimate with incomplete road coverage.</div>
     {custom&&area.remote===area.total&&<strong>No verified route reduced this estimate. Missing road data can make the whole area look remote.</strong>}
    </div>}
   </div>}
   {selected!==0 && <label style={{display:'block',margin:'8px 0'}}><input type="checkbox" checked={!!options.matchAll} onChange={e=>setOptions({...options,matchAll:e.target.checked})}/> Show only areas matching every selected terrain condition</label>}
   <label style={{display:'block'}}>Within a mapped wildfire perimeter <select value={options.fire} onChange={e=>setOptions({...options,fire:e.target.value as IdahoFirePeriod|'none'})}><option value="none">Any fire history</option>{(Object.entries(periods) as [IdahoFirePeriod,string][]).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
   {hasTerrain && <><div className="small" aria-label="Terrain conditions legend" style={{display:'flex',flexWrap:'wrap',gap:10,margin:'8px 0'}}>{visibleCategories.map(id=><span key={id}><span aria-hidden="true" style={{display:'inline-block',background:custom&&id===1?'#ffaa34':terrainColors[id],width:12,height:12,marginRight:4}}/>{terrainLabels[id]}</span>)}</div></>}
   </fieldset>
  </details>
  {!checking&&options.remote&&!custom&&hasRoadTerrain(state,unit)&&<RoadTerrainKey state={state}/>}
  {error && <p role="alert">{error}</p>}
  {open && !checking && hasTerrain && matched===0 && <p className="small muted">No mapped areas meet these settings in this unit.</p>}
  <details className="small" style={{marginTop:12}}>
   <summary style={{padding:'8px 0',cursor:'pointer',fontWeight:600}}>Map layer details and sources</summary>
   <p className="small muted">Choose map layers and terrain conditions for {areaName}. Dates and sources appear beside each layer. NOAA snowpack is a separate current-service layer.</p>
   {state==='CO'&&<p className="small muted">Colorado terrain uses CPW unit boundaries, BLM surface management, USGS elevation and mapped USGS, BLM and Forest Service routes. Mapped routes may be missing, private, closed or seasonal; public management does not establish hunting access. Terrain is an approximate 100-meter snapshot, not a measure of hunting pressure.</p>}
   {state==='WY'&&<p className="small muted">Wyoming terrain uses species-specific WGFD hunt areas, BLM surface management, USGS elevation and mapped USGS, BLM and Forest Service routes. Mapped routes may be missing, private, closed or seasonal; public management does not establish hunting access. Terrain is an approximate 100-meter snapshot, not a measure of hunting pressure.</p>}
   {state==='MT'&&<p className="small muted">Montana terrain uses FWP’s 2026 species-specific hunting districts, BLM surface management, USGS elevation and mapped USGS, BLM and Forest Service routes. Mapped routes may be missing, private, closed or seasonal; public management does not establish hunting access. Terrain is an approximate 100-meter snapshot, not a measure of hunting pressure.</p>}
   {state==='NM'&&<p className="small muted">New Mexico terrain uses NMDOW game management units, BLM surface management, USGS elevation and mapped USGS, BLM and Forest Service routes. Some USGS road data comes from a February 2026 snapshot and may omit nearby roads outside New Mexico. Mapped routes may be missing, private, closed or seasonal; public management does not establish hunting access. Terrain is an approximate 100-meter snapshot, not a measure of hunting pressure.</p>}
   {state==='AZ'&&<p className="small muted">Arizona terrain uses Arizona Game and Fish unit boundaries, BLM surface management, USGS elevation and mapped USGS, BLM and Forest Service routes. Some USGS road data comes from a February 2026 snapshot and may omit nearby roads outside Arizona. Mapped routes may be missing, private, closed or seasonal; public management does not establish hunting access. Terrain is an approximate 100-meter snapshot, not a measure of hunting pressure.</p>}
   {(['OR','NV','UT','WA'] as string[]).includes(state)&&<p className="small muted">Terrain uses the selected state wildlife agency&apos;s boundaries, BLM surface management, USGS elevation, and mapped USGS, BLM and Forest Service routes. Some USGS road data comes from a February 2026 state snapshot and may omit nearby roads outside the state. Mapped routes may be missing, private, closed or seasonal; public management does not establish hunting access. Terrain is an approximate {state==='UT'?(grid?.resolutionM ?? 100):100}-meter snapshot, not a measure of hunting pressure.</p>}
   {hasTerrain && <p className="small muted">Colors show selected conditions on public-managed cells; combined labels show where conditions overlap. {options.matchAll?'Only areas meeting every selected terrain condition are shown.':'Areas meeting any selected terrain condition are shown.'} {options.fire!=='none'?'The selected fire period restricts the displayed terrain. ':''}Terrain colors are translucent and can blend with fire, drought or snow colors underneath.</p>}
   {!custom&&hasRoadTerrain(state,unit)&&<p className="small muted">Orange adds public-managed ground more than one straight-line mile from mapped verified roads. Blue uses the original road and motorized trail inventory. Roads with unknown access are left out, so an unmarked public road may be closer than the map suggests. It uses published route evidence; changing a road filter or a seasonal closure display does not recalculate it.</p>}
   {custom&&<p className="small muted">Orange shows public-managed ground beyond the selected distance. Road cells and terrain pixels add a safety margin along the edges. The verified network excludes unconfirmed roads. Smaller motorized trails may be closer. Road visibility filters do not affect distances. The acreage uses the mapped public footprint, which can include inaccessible land.</p>}
   <p className="small muted">Saved map views include your layer and terrain settings across the state. Share view copies a link to these settings for this unit.</p>
   <p className="small muted">Fire age colors show the most recent mapped perimeter in each approximately {state==='UT'?(grid?.resolutionM ?? 100):100}-meter cell, not habitat productivity. Fire records cover {meta.fireCoverage} and are incomplete; perimeters can include unburned and private land. Drought shows {meta.droughtDate} categories; its colors can be covered by wildfire. The <a href="https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer">NOAA snow layer</a> is modeled water in snow, not measured snow depth; the station is a separate point observation. Routes and public management do not establish legal access. Check current maps, closures and regulations.</p>
   {showSnowpack && <p className="small muted">NOAA models snow water equivalent in inches at about 1 km resolution. The feed can be delayed. Values from 0 to 0.04 inches and areas with missing data are transparent. Fire and drought layers draw above snowpack.</p>}
  </details>
 </details>;
}
