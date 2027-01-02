'use client';
import {mtRoadNote} from '@/lib/mtRoadReview';
import BmaRouteKey from './BmaRouteKey';
import {bmaRoutePaint,bmaRoutes} from '@/lib/roadStyles';
import {showBlmRules} from './BlmRoadRules';
import {facilityPopup} from './RoadFacilities';
import {roadHits} from '@/lib/roadHits';
import {useRoadDate} from './useRoadDate';
import {useSeasonalLayer} from './useSeasonalLayer';
import {mvumClosureLabel,mvumWindowNote,localMonthDay} from '@/lib/mvumSeason';
import {adminRoadPopup} from './forestAdminRoads';
import {privateRoadNote,hpmsNote,blockManagementNote,vehicleNote,timberNote} from '@/lib/roadAccessNotes';
import {useEffect,useRef,useState} from 'react';
import maplibregl,{type Map as MapLibreMap} from 'maplibre-gl';
import {onStyleReady} from '@/lib/basemap';
import {blmSmall,conflictNote,RoadConfidence,appendAccessContext,appendRoadSource,roadClasses,roadConfidenceIds,removeRoadConfidence} from './RoadConfidence';
import {useStateRoadTiles} from './useStateRoadTiles';
import meta from '../../data/mt-a620-access-meta.json';

const source='mt-a620-access';
const layers=['mt620-bma-area','mt620-bma-line','mt620-restricted','mt620-closed-area','mt620-roads','mt620-restricted-roads','mt620-blm-roads','mt620-easement-area','mt620-easement','mt620-bma-access','mt620-bma-retrieval','mt620-bma-closed','mt620-points','mt620-dnrc-roads','mt620-closed-x','mt620-small-blm'];
const closedIcon='mt620-closed-x-icon';
const value=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v).trim():'';
const isSafePdf=(v:string)=>{try{const u=new URL(v);return u.protocol==='https:'&&u.hostname==='fwp.mt.gov'&&u.pathname.toLowerCase().endsWith('.pdf');}catch{return false;}};
const visible=(on:boolean)=>on?'visible':'none';

/** FWP map features are source records, not a connected route or permission to enter. */
export function Montana620Access({map,open}:{map:MapLibreMap|null;open:boolean}) {
 const [small,setSmall]=useState(false);
 const [bma,setBma]=useState(true),[easements,setEasements]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState('');
 const {clock,control,current}=useRoadDate(map,open,'MT');
 const [fsRoads,setFsRoads]=useState(true);
 const regional=useStateRoadTiles(map,'MT',source,open&&ready,'/montana-access/a620.geojson');
 useSeasonalLayer(map,ready,source,closedIcon,clock,fsRoads,small,regional.seasonal);
 const regionalSources=useRef(regional.sources);
 regionalSources.current=regional.sources;
 useEffect(()=>{
  if(!open||!map)return;let cancelled=false;
  const onError=(e:maplibregl.ErrorEvent)=>{if((e as maplibregl.ErrorEvent&{sourceId?:string}).sourceId===source)setError('Montana access map data could not be loaded.');};
  const click=(e:maplibregl.MapMouseEvent)=>{
   if(facilityPopup(map,e))return;
   if(adminRoadPopup(map,e))return;
   const ids=[...layers,...roadConfidenceIds('MT')].reverse().filter(id=>map.getLayer(id)&&map.getLayoutProperty(id,'visibility')!=='none');
   const hits=ids.length?roadHits(map,e.point,ids):[];
   const p=hits[0]?.properties;if(!p){showBlmRules(map,e);return;}
   const kind=value(p.kind),name=value(p.BMANAME),type=value(p.PTYPE),klass=value(p.CLASS);
   const county=kind==='missoula'||kind==='flathead';
   const extra:Record<string,string>={mt_trust:'DNRC trust tract · verify vehicle use separately',lincoln_old:'Lincoln County petition record',lincoln:'Lincoln County road ownership',beaverhead:'Beaverhead County active road',fs_basic:'Forest Service public vehicle inventory',fs_access:'Forest Service easement'};
   const mvum=kind==='fs_road'||kind==='fs_trail';
   const reviewed=mtRoadNote(p);
   const title=reviewed?roadClasses[p.accessClass]?.label:mvum?'Forest Service motor vehicle map':privateRoadNote(p)||hpmsNote(p)||extra[kind]||(county?(kind==='missoula'?'Missoula County road access':'Flathead County road designation'):p.ownershipConflict?conflictNote:kind==='mt_travel'?'Montana travel inventory · public ownership match':kind==='blm_limited_road'?'BLM limited road':kind==='blm_public_road'?'BLM road record':kind==='mt_local'?'Montana DOT local road · state ownership cross-check':kind==='bma_point'?'FWP Block Management point':kind==='bma_route'?'FWP Block Management route':kind==='bma_restricted'?'FWP Block Management restriction':kind==='bma_closed'?'FWP restricted Block Management area':kind==='bma_area'?'FWP Block Management Area':kind.startsWith('mdt_')?'Montana DOT state-maintained road':kind==='mt_road'?'Montana road inventory':kind==='dnrc_road'?'Montana DNRC road record':kind==='blm_road'?'BLM motorized route record':'BLM access easement');
   const fields=reviewed?[["Road",p.name],["Route",p.ROUTE_ID]]:mvum?[["Name",p.name],["Route",p.id],["Designation",p.mvum_symbol_name]]:privateRoadNote(p)||hpmsNote(p)?[["Road",p.name],["Route",p.ROUTE_ID],["Recorded access",p.Access]]:extra[kind]?[["Name",p.name],["Vehicle suitability",p.oper_maint_level],["Record",p.RECORDING_NUMBER],["Ownership",p.Ownership]]:county?[["Road",p.name],["Access",p.access??p.Designation],["Jurisdiction",p.jurisdiction]]:kind==='mt_travel'||kind==='mt_local'||kind.startsWith('mdt_')?[["Road",p.ROUTE_NAME],["Route",p.SIGN_ROUTE??p.ROUTE_ID],["System",p.SYSTEM]]:kind.startsWith('bma_')?[["Area",name],["BMA",p.BMANUM],["Permission type",type],["Map feature",klass]]:kind==='mt_road'?[["Road",[p.St_Name,p.St_PosTyp].map(value).filter(Boolean).join(' ')],["Road class",p.RoadClass],["Ownership",p.Ownership],["Recorded access",p.Access],["Surface",p.SurfaceType]]:kind==='dnrc_road'?[["Road",p.RoadName??p.CommonName],["Type",p.RoadType],["Status",p.Status],["Open for use to",p.OpenForUseTo],["Jurisdiction",p.Jurisdict],["Source",p.Source]]:kind==='blm_road'?[["Name",p.ROUTE_PRMRY_NM],["OHV designation",p.PLAN_OHV_ROUTE_DSGNTN],["Allowed travel",p.PLAN_ALLOW_MODE_TRNSPRT],["Access restriction",p.PLAN_ACCESS_RSTRCT],["Season restriction",p.PLAN_SEASON_RSTRCT_CODE],["Details",p.OHV_DSGNTN_LIM_EXPLAIN]]:[["Name",p.FEATURE_NAME],["Map label",p.MAP_LABEL],["Restrictions",p.RESTRICTIONS],["Recorded at",p.RECORDING_LOCATION],["Record number",p.RECORDING_NUMBER]];
   const note=reviewed?reviewed:mvum?[mvumWindowNote(p,...localMonthDay(current.current,'America/Denver')),'Check posted signs and current orders.'].filter(Boolean).join('\n'):privateRoadNote(p)||hpmsNote(p)?'Check posted signs.':extra[kind]?'Check current travel rules and easement terms before driving.':p.ownershipConflict?'Check current agency records.':county||kind==='mt_travel'||kind==='mt_local'?(roadClasses[p.accessClass]?.label??'Check road access'):kind==='blm_public_road'?value(p.PLAN_ALLOW_MODE_TRNSPRT):kind.startsWith('mdt_')?'State-maintained route. Check current orders and posted signs.':kind.startsWith('bma_')?`${blockManagementNote(p,current.current)} Species, season and vehicle rules vary by property. Check the current property map and posted signs.`:kind==='mt_road'||kind==='dnrc_road'?'Road inventory only. Public access and connecting routes are unverified.':kind==='blm_road'||kind==='blm_limited_road'?'Check the BLM designation and vehicle restrictions for this route.':'Easement conditions apply; the surrounding private land is not necessarily open.';
   const content=document.createElement('div');content.style.whiteSpace='pre-line';content.style.color='#222';content.textContent=[title,mvumClosureLabel(p,...localMonthDay(current.current,'America/Denver')),vehicleNote(p),timberNote(p),...fields.map(([k,v])=>value(v)?`${k}: ${value(v)}`:'').filter(Boolean),note].join('\n');
   const pdf=value(p.PDFMAP);if(isSafePdf(pdf)){const link=document.createElement('a');link.href=pdf;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open FWP property map and rules (PDF)';content.append(document.createElement('br'),link);}
   appendAccessContext(content,p,hits,{...regionalSources.current,...meta.sources});
   appendRoadSource(content,(meta.sources as Record<string,string>)[kind]??regionalSources.current[kind],p.source_id,p,e.lngLat);
   const street=document.createElement('a');street.href=`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${e.lngLat.lat},${e.lngLat.lng}`;street.target='_blank';street.rel='noopener noreferrer';street.textContent='View location in Google Street View';content.append(document.createElement('br'),street,document.createTextNode(' (coverage varies; imagery does not establish access).'));
   showBlmRules(map,e,content);
   new maplibregl.Popup({className:'road-popup',maxWidth:'320px'}).setLngLat(e.lngLat).setDOMContent(content).addTo(map);
  };
  map.on('error',onError);
  onStyleReady(map,()=>{if(cancelled)return;try{
   map.addSource(source,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
   const add=(layer:maplibregl.AddLayerObject)=>map.addLayer(layer,'units-line');
   add({id:layers[0],type:'fill',source,filter:['==',['get','kind'],'bma_area'],paint:{'fill-color':'#9966db','fill-opacity':0.16}});
   add({id:layers[1],type:'line',source,filter:['==',['get','kind'],'bma_area'],paint:{'line-color':'#c391ff','line-width':1.5}});
   add({id:layers[2],type:'fill',source,filter:['==',['get','kind'],'bma_restricted'],paint:{'fill-color':'#e7794a','fill-opacity':0.45}});
   add({id:layers[3],type:'fill',source,filter:['==',['get','kind'],'bma_closed'],paint:{'fill-color':'#de4343','fill-opacity':0.45}});
   add({id:layers[4],type:'line',source,filter:['all',['==',['get','kind'],'mt_road'],['==',['get','route_group'],'unverified']],paint:{'line-color':'#03c6ed','line-width':2}});
   map.addLayer({id:layers[13],type:'line',source,filter:['all',['==',['get','kind'],'dnrc_road'],['==',['get','route_group'],'unverified']],paint:{'line-color':'#03c6ed','line-width':2}},layers[4]);
   add({id:layers[5],type:'line',source,filter:['all',['in',['get','kind'],['literal',['mt_road','dnrc_road']]],['==',['get','route_group'],'restricted']],paint:{'line-color':'#b7b7b7','line-width':2,'line-dasharray':[3,2]}});
   add({id:layers[15],type:'line',source,filter:blmSmall,paint:{'line-color':'#d998f4','line-width':3,'line-dasharray':[2,1]}});
   add({id:layers[6],type:'line',source,filter:['==',['get','kind'],'blm_road'],paint:{'line-color':'#b7b7b7','line-width':2}});
   add({id:layers[7],type:'fill',source,filter:['in',['get','kind'],['literal',['easement_area','fs_access','mt_trust']]],paint:{'fill-color':'#33dbad','fill-opacity':0.25}});
   add({id:layers[8],type:'line',source,filter:['in',['get','kind'],['literal',['easement_line','easement_area','fs_access','mt_trust']]],paint:{'line-color':'#33dbad','line-width':4,'line-dasharray':[1,1]}});
   bmaRoutes.forEach(({kind,color},i)=>add({id:layers[9+i],type:'line',source,
    filter:['all',['==',['get','kind'],'bma_route'],['==',['get','CLASS'],kind]],paint:bmaRoutePaint(color)}));
   const canvas=document.createElement('canvas');canvas.width=20;canvas.height=20;const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
   const draw=()=>{ctx.beginPath();ctx.moveTo(4,4);ctx.lineTo(16,16);ctx.moveTo(16,4);ctx.lineTo(4,16);ctx.stroke();};
   ctx.lineCap='round';ctx.strokeStyle='#fff';ctx.lineWidth=5;draw();ctx.strokeStyle='#be0018';ctx.lineWidth=3;draw();
   if(!map.hasImage(closedIcon))map.addImage(closedIcon,ctx.getImageData(0,0,20,20),{pixelRatio:2});
   add({id:layers[14],type:'symbol',source,filter:['all',['==',['get','kind'],'bma_route'],['==',['get','CLASS'],'Closed Road']],layout:{'symbol-placement':'line','symbol-spacing':65,'icon-image':closedIcon,'icon-allow-overlap':true,'icon-ignore-placement':true}});
   add({id:layers[12],type:'circle',source,filter:['==',['get','kind'],'bma_point'],paint:{'circle-color':['case',['in',['get','CLASS'],['literal',['Sign-in Box','Parking Sign-in Box']]],'#ffcc52',['==',['get','CLASS'],'Parking Area'],'#5fd1ff','#dfadff'],'circle-radius':6,'circle-stroke-color':'#1a1a1a','circle-stroke-width':2}});
   map.on('click',click);setReady(true);
  }catch{setError('Montana access layers could not be loaded.');}});
  return()=>{cancelled=true;setReady(false);map.off('error',onError);map.off('click',click);for(const id of [...layers].reverse())if(map.getLayer(id))map.removeLayer(id);removeRoadConfidence(map,'MT');if(map.getSource(source))map.removeSource(source);if(map.hasImage(closedIcon))map.removeImage(closedIcon);};
 },[map,open]);
 useEffect(()=>{if(!map||!ready)return;for(const [id,on] of [[layers[0],bma],[layers[1],bma],[layers[2],bma],[layers[3],bma],[layers[4],false],[layers[5],false],[layers[6],false],[layers[7],easements],[layers[8],easements],[layers[9],bma],[layers[10],bma],[layers[11],bma],[layers[12],bma],[layers[13],false],[layers[14],bma],[layers[15],small]] as [string,boolean][])if(map.getLayer(id))map.setLayoutProperty(id,'visibility',visible(on));},[map,ready,bma,easements,small]);
 if(!open)return null;
 const legend=[...roadClasses.map(({color,label})=>[color,label]),['#ffcc52','Sign-in or parking / sign-in box (point)'],['#5fd1ff','Parking area (point)'],['#dfadff','Map box or ranch headquarters (point)'],['#c391ff','BMA boundary'],['#e7794a','FWP restriction area; tap for type'],['#b7b7b7','Private, restricted or unclassified route (optional)'],['#33dbad','Easement or trust tract (optional)']];
 return <section className="card" aria-label="Antelope district 620 roads and access" style={{margin:'12px 0'}}>
  <details className="map-control-group">
   <summary>Roads and Block Management · antelope 620</summary>
   <p className="small muted">Tap a road for its source or a Block Management feature for its property rules.</p>
   {control}
   <RoadConfidence map={map} ready={ready} source={source} state="MT" beforeLayer={layers[9]} onPublicChange={setFsRoads}/>
   <div style={{display:'flex',flexWrap:'wrap',gap:12}}>
    <label><input type="checkbox" checked={bma} onChange={e=>setBma(e.target.checked)}/> FWP Block Management vehicle routes, closures and access points</label>
    {bma&&<BmaRouteKey/>}
    <label><input type="checkbox" checked={small} onChange={e=>setSmall(e.target.checked)}/> Smaller BLM motorized routes</label>
    <label><input type="checkbox" checked={easements} onChange={e=>setEasements(e.target.checked)}/> BLM, Forest Service and trust land easements</label>
   </div>
   <details className="small" style={{margin:'12px 0'}}><summary style={{cursor:'pointer',padding:'8px 0',fontWeight:600}}>Map legend</summary><div aria-label="Montana access map legend" style={{display:'grid',gap:6,marginTop:8}}>{legend.map(([color,label])=><div key={label} style={{display:'flex',alignItems:'center',gap:10}}><span aria-hidden="true" style={{width:28,flex:'0 0 28px',height:label.includes('(point)')?12:4,borderRadius:label.includes('(point)')?'50%':0,background:color}}/><span>{label}</span></div>)}</div></details>
   <details className="small" style={{margin:'12px 0'}}><summary style={{cursor:'pointer',padding:'8px 0',fontWeight:600}}>Road access details and sources</summary>
   <p className="small muted">Tap a point, road or area for its FWP map and rules when available. The FWP features reproduce agency map records; check the current PDF, species, dates, permission and vehicle rules. Use Land layers for public and private ownership. This FWP dataset identifies vehicle routes, retrieval roads and closures. Check the property map for hiking and off-highway vehicle rules.</p>
   <p className="small muted">The 620 review compares federal highway ownership with Montana DOT road and travel records. Refuge roads use Fish and Wildlife Service records and maps. A road can be public yet impassable. Confirm closures before driving.</p>
   <p className="small muted">Montana road records may omit ownership and access restrictions. Many mapped roads may be private, even when the source does not mark them that way. A blank field does not mean public access. A BMA road applies only under that property’s rules; a sign-in box or parking point does not by itself authorize entry. FWP’s map snapshot is for {meta.districtYear}; fetched {meta.fetched}. Agreements, closures and access can change. <a href="https://fwp.mt.gov/hunt/access/blockmanagement/guide-maps" target="_blank" rel="noreferrer">Current FWP maps and updates</a> · <a href="https://gis.mtmdt.us/server/rest/services/MDTGIS/State_Maintained_Routes/MapServer" target="_blank" rel="noreferrer">Montana DOT state-maintained routes</a> · <a href="https://gisservice.mt.gov/ArcGIS/rest/services/msdi_transportation_map_v1/MapServer/0" target="_blank" rel="noreferrer">Montana road inventory</a> · <a href="https://www.blm.gov/programs/recreation/recreation-programs/travel-and-transportation/public-lands-access-data" target="_blank" rel="noreferrer">BLM access data</a></p>
   </details>
  </details>
  {(error||regional.notice)&&<p role="status">{error||regional.notice}</p>}
 </section>;
}
