'use client';

import {useEffect, useState} from 'react';
import type {ImageSource, Map as MlMap} from 'maplibre-gl';
import {useStateConfig} from './StateContext';
import {UnitMap} from './UnitMap';
import {hasRoadTerrain, RoadTerrainKey, RoadTerrainLayer, roadTerrainLayerId} from './RoadTerrainLayer';
import {RegionalRoads} from './RegionalRoads';
import {WashingtonAccessRoutes} from './WashingtonAccessRoutes';
import {SavedMapViews} from './SavedMapViews';
import {onStyleReady} from '@/lib/basemap';
import {DEFAULT_EXPLORER_VIEW, readExplorerView, writeExplorerView, type ExplorerView} from '@/lib/idExplorerView';
import {idTerrainCategory} from '@/lib/idFireMask';
import {firePeriodsFor, type IdahoFirePeriod} from '@/lib/idSnapshot';
import cornersByState from '../../public/state-terrain/corners.json';
import idMeta from '../../public/state-terrain/id/snapshot.json';
import coMeta from '../../public/state-terrain/co/snapshot.json';
import wyMeta from '../../public/state-terrain/wy/snapshot.json';
import mtMeta from '../../public/state-terrain/mt/snapshot.json';
import utMeta from '../../public/state-terrain/ut/snapshot.json';
import waMeta from '../../public/state-terrain/wa/snapshot.json';
import nmMeta from '../../public/state-terrain/nm/snapshot.json';
import orMeta from '../../public/state-terrain/or/snapshot.json';
import nvMeta from '../../public/state-terrain/nv/snapshot.json';
import azMeta from '../../public/state-terrain/az/snapshot.json';

const metadata={ID:idMeta,CO:coMeta,WY:wyMeta,MT:mtMeta,UT:utMeta,WA:waMeta,NM:nmMeta,OR:orMeta,NV:nvMeta,AZ:azMeta};
const snowServer='https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer';
const terrainColors=['#35d5f0','#bc85ff','#397fff','#ff72ba','#5de4c0','#e7afff','#ffffff'];
const terrainRgb=[...terrainColors,terrainColors[0]].map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
const terrainNames=['Remote','Above 9,000 ft','Remote + high','Steep','Remote + steep','High + steep','All three'];
const fireColors=['#db302f','#f18b1c','#2ca759','#edcc38'];

export function StateTerrainMap(props: Parameters<typeof UnitMap>[0]) {
 const {code,name}=useStateConfig();
 const [map,setMap]=useState<MlMap|null>(null);
 const [ready,setReady]=useState(false);
 const [view,setView]=useState(DEFAULT_EXPLORER_VIEW);
 const [pixels,setPixels]=useState<ImageData|null>(null);
 const [weatherError,setWeatherError]=useState('');
 const [terrainError,setTerrainError]=useState('');
 const [shareLink,setShareLink]=useState('');
 const root='/state-terrain/'+code.toLowerCase();
 const corners=cornersByState[code] as [[number,number],[number,number],[number,number],[number,number]];
 const snapshot=metadata[code];
 const year=Number(snapshot.snapshot.slice(0,4));
 const activeTerrain = view.terrain.remote||view.terrain.high||view.terrain.steep||view.terrain.fire!=='none';

 useEffect(()=>{
  const initial=readExplorerView(window.location.search);
  if(initial)setView(initial);
 },[]);

 useEffect(()=>{
  if(!map)return;
  let cancelled=false;
  onStyleReady(map,()=>{
   if(cancelled)return;
   const before=map.getLayer('units-line')?'units-line':undefined;
   const empty:GeoJSON.FeatureCollection={type:'FeatureCollection',features:[]};
   map.addSource('overview-snow',{type:'raster',tileSize:256,
    bounds:[corners[0][0],corners[2][1],corners[2][0],corners[0][1]],
    tiles:[`${snowServer}/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image&layers=show:7`],
    attribution:'Snow: NOAA NOHRSC'});
   map.addSource('overview-fire',{type:'image',url:root+'/wildfire.png',coordinates:corners});
   map.addSource('overview-drought',{type:'geojson',data:empty});
   map.addSource('overview-stations',{type:'geojson',data:empty});
   map.addLayer({id:'overview-snow',type:'raster',source:'overview-snow',layout:{visibility:'none'},paint:{'raster-opacity':0.73}},before);
   map.addLayer({id:'overview-drought',type:'fill',source:'overview-drought',layout:{visibility:'none'},
    paint:{'fill-color':['match',['get','level'],0,'#ffff00',1,'#fcd37f',2,'#ffaa00',3,'#e60000',4,'#730000','#999'],'fill-opacity':0.38}},before);
   map.addLayer({id:'overview-fire',type:'raster',source:'overview-fire',layout:{visibility:'none'},paint:{'raster-opacity':0.85,'raster-resampling':'nearest','raster-fade-duration':0}},before);
   map.addLayer({id:'overview-stations',type:'circle',source:'overview-stations',layout:{visibility:'none'},
    paint:{'circle-radius':5,'circle-color':['case',['==',['get','percent'],-1],'#777',['<',['get','percent'],80],'#ef7d25',['<',['get','percent'],120],'#5bbbe9','#1461a5'],'circle-stroke-color':'#fff','circle-stroke-width':1}},before);
   setReady(true);
  });
  return ()=>{cancelled=true;setReady(false);};
 },[map,root,corners]);

 useEffect(()=>{
  if(!map||!ready)return;
  for(const [id,show] of [['overview-fire',view.fire],['overview-drought',view.drought],['overview-snow',view.snowpack],['overview-stations',view.station]] as const){
   map.setLayoutProperty(id,'visibility',show?'visible':'none');
  }
 },[map,ready,view.fire,view.drought,view.snowpack,view.station]);

 useEffect(()=>{
  if(!map||!ready||(!view.drought&&!view.station))return;
  const controller=new AbortController();
  void fetch(root+'/weather.json',{signal:controller.signal}).then(res=>{
   if(!res.ok)throw new Error();
   return res.json();
  }).then(data=>{
   map.getSource<import('maplibre-gl').GeoJSONSource>('overview-drought')?.setData(data.drought);
   map.getSource<import('maplibre-gl').GeoJSONSource>('overview-stations')?.setData(data.stations);
   setWeatherError('');
  }).catch(()=>{if(!controller.signal.aborted)setWeatherError('Could not load statewide drought and snow station data.');});
  return ()=>controller.abort();
 },[map,ready,root,view.drought,view.station]);

 useEffect(()=>{
  if(!activeTerrain||pixels)return;
  let cancelled=false;
  const image=new Image();
  image.src=root+'/terrain.png';
  void image.decode().then(()=>{
   if(cancelled)return;
   const canvas=document.createElement('canvas');
   canvas.width=image.width;canvas.height=image.height;
   const ctx=canvas.getContext('2d');
   if(!ctx)throw new Error();
   ctx.drawImage(image,0,0);
   setPixels(ctx.getImageData(0,0,canvas.width,canvas.height));setTerrainError('');
  }).catch(()=>{if(!cancelled)setTerrainError('Could not load the statewide terrain layer.');});
  return ()=>{cancelled=true;};
 },[activeTerrain,pixels,root]);

 useEffect(()=>{
  if(!ready||!map)return;
  if(!activeTerrain){
   if(map.getLayer('overview-terrain'))map.setLayoutProperty('overview-terrain','visibility','none');
   return;
  }
  if(!pixels)return;
  const canvas=document.createElement('canvas');
  canvas.width=pixels.width;canvas.height=pixels.height;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const result=ctx.createImageData(pixels.width,pixels.height);
  for(let i=0;i<pixels.data.length;i+=4){
   const category=idTerrainCategory(pixels.data[i],pixels.data[i+1],pixels.data[i+2],view.terrain);
   if(category){
    const rgb=terrainRgb[category-1];
    result.data[i]=rgb[0];result.data[i+1]=rgb[1];result.data[i+2]=rgb[2];result.data[i+3]=180;
   }
  }
  ctx.putImageData(result,0,0);
  const url=canvas.toDataURL();
  const source=map.getSource<ImageSource>('overview-terrain');
  if(source){
   source.updateImage({url,coordinates:corners});map.setLayoutProperty('overview-terrain','visibility','visible');
  } else {
   map.addSource('overview-terrain',{type:'image',coordinates:corners,url});
   map.addLayer({id:'overview-terrain',type:'raster',source:'overview-terrain',paint:{'raster-resampling':'nearest','raster-fade-duration':0}},map.getLayer(roadTerrainLayerId('state'))?roadTerrainLayerId('state'):'overview-stations');
  }
 },[activeTerrain,map,ready,pixels,corners,view.terrain]);

 const selected=(view.terrain.remote?1:0)|(view.terrain.high?2:0)|(view.terrain.steep?4:0);
 return <main>
  <section className="wrap card" style={{margin:'16px auto',padding:20}}>
   <h1>{name} Terrain Map</h1>
   <p className="small muted">Open a unit for finer detail and local access layers.</p>
   <SavedMapViews key={code} state={code} enabled settings={view} onApply={setView}/>
   <details className="map-control-group">
    <summary>Map layers</summary>
    <div className="checks2">
     <label><input type="checkbox" checked={view.fire} onChange={e=>setView({...view,fire:e.target.checked})}/> Wildfire age</label>
     <label><input type="checkbox" checked={view.drought} onChange={e=>setView({...view,drought:e.target.checked})}/> Drought · {snapshot.droughtDate}</label>
     <label><input type="checkbox" checked={view.snowpack} onChange={e=>setView({...view,snowpack:e.target.checked})}/> Snowpack (NOAA model)</label>
     <label><input type="checkbox" checked={view.station} onChange={e=>setView({...view,station:e.target.checked})}/> Nearby snow stations</label>
    </div>
    {view.fire&&<div className="sma-key small" aria-label="Wildfire age legend">{[String(year),'1–4 years','5–10 years','11+ years'].map((label,i)=><span key={label}><i aria-hidden="true" style={{width:12,height:12,background:fireColors[i]}}/>{label}</span>)}</div>}
   </details>
   <details className="map-control-group">
    <summary>Find overlapping terrain</summary>
    <div className="checks2">
     {([['remote','More than 1 mile from mapped roads and motorized trails'],['high','Above 9,000 feet'],['steep','Slope 20° or steeper']] as const).map(([key,label])=>
      <label key={key}><input type="checkbox" checked={view.terrain[key]} onChange={e=>setView({...view,terrain:{...view.terrain,[key]:e.target.checked}})}/> {label}</label>)}
    </div>
    {selected!==0&&<label style={{display:'block'}}><input type="checkbox" checked={!!view.terrain.matchAll} onChange={e=>setView({...view,terrain:{...view.terrain,matchAll:e.target.checked}})}/> Show only areas matching every selected terrain condition</label>}
    <label>Within a mapped wildfire perimeter <select value={view.terrain.fire} onChange={e=>setView({...view,terrain:{...view.terrain,fire:e.target.value as IdahoFirePeriod|'none'}})}>
     <option value="none">Any fire history</option>
     {Object.entries(firePeriodsFor(year)).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></label>
    {activeTerrain&&<div className="sma-key small" aria-label="Terrain conditions legend">
     {!selected?<span>Blue marks the selected fire period on public-managed land</span>:terrainNames.map((label,i)=>(((i+1)&selected)===(i+1)&&(!view.terrain.matchAll||i+1===selected))&&
      <span key={label}><i aria-hidden="true" style={{width:12,height:12,background:terrainColors[i]}}/>{label}</span>)}
    </div>}
   </details>
   {view.terrain.remote&&view.terrain.roadMiles&&<p className="small muted">This overview uses the standard one-mile layers. Open the saved view on a unit map for its custom road distance.</p>}
   {view.terrain.remote&&hasRoadTerrain(code,'state')&&<RoadTerrainKey state={code} partial/>}
   {code!=='WA'&&<RegionalRoads state={code} map={ready?map:null} open/>}
   {code==='WA'&&<WashingtonAccessRoutes unit="state" map={ready?map:null} open/>}
   <details className="map-control-group"><summary>Map layer details and sources</summary>
    <p className="small muted">The statewide overview combines available agency unit snapshots at a coarser resolution. Fire records cover {snapshot.fireCoverage}. Terrain colors show public-managed cells. Data coverage and legal access vary. The <a href={snowServer}>NOAA snowpack layer</a> shows modeled water in snow.</p>
   </details>
   <button type="button" className="btn small" onClick={()=>setShareLink(`${window.location.origin}/map?state=${code}&terrain=1&${writeExplorerView(view)}`)}>Share view</button>
   {shareLink&&<label className="small">Share link <input readOnly value={shareLink} onFocus={e=>e.currentTarget.select()} style={{width:'100%'}}/></label>}
   {(terrainError||weatherError)&&<p role="status" className="small">{terrainError||weatherError}</p>}
  </section>
  <RoadTerrainLayer map={ready?map:null} state={code} area="state" corners={corners} enabled={view.terrain.remote}/>
  <div className="mapbox">
   <UnitMap {...props} bare onMapReady={setMap} exploring terrainSearch={writeExplorerView(view)}/>
  </div>
 </main>;
}
