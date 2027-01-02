'use client';
import {mtRoadNote} from '@/lib/mtRoadReview';
import BmaRouteKey from './BmaRouteKey';
import {bmaRoutePaint} from '@/lib/roadStyles';
import {showBlmRules} from './BlmRoadRules';
import {facilityPopup} from './RoadFacilities';
import {roadHits} from '@/lib/roadHits';
import {useRoadDate} from './useRoadDate';
import {goldCreekClosure,goldCreekOrder,ownershipWarning} from '@/lib/roadReview';
import {adminRoadPopup} from './forestAdminRoads';

import {lincolnSheets} from '@/lib/lincolnAtlas';
import {privateRoadNote,hpmsNote,blockManagementNote,districtNote,timberNote,vehicleNote} from '@/lib/roadAccessNotes';
import {useEffect, useState} from 'react';
import maplibregl, {type Map as MlMap, type MapMouseEvent} from 'maplibre-gl';
import type {StateCode} from '@/lib/states';
import {onStyleReady} from '@/lib/basemap';
import {mvumClosureLabel,mvumVehicleStatus,mvumWindowNote,localMonthDay} from '@/lib/mvumSeason';
import {blmSmall, conflictNote, appendAccessContext,appendRoadSource, removeRoadConfidence, RoadConfidence, roadClasses, roadConfidenceIds} from './RoadConfidence';
import {useStateRoadTiles} from './useStateRoadTiles';

const forestRights='regional-forest-rights';
const forestSource='https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MAPLandEasement_01/MapServer/0';
const source='regional-road-network';
const closure='regional-road-closure';
const trail='regional-smaller-motorized';
const mappedTrail='regional-mapped-trail';
const easement='regional-road-easement';
const easementArea='regional-road-easement-area';
const properties='regional-access-properties';
const propertyRoutes='regional-access-routes';
const propertyPoints='regional-access-points';
const fullSize=['passengervehicle','highclearancevehicle'];
const validName=['itdName','FullName','StrtConcat','name','RoadName','ROUTE_NAME','ROAD_NM','ROUTE_PRMRY_NM','FULLNAME','FEATURE_NAME','NAME','Name','BMANAME'];
const validId=['id','RouteID','RouteId','ROUTE_ID','StateRouteNumber','ROAD_NO','RoadNumber','SHSNumber'];
const timeZones:Partial<Record<StateCode,string>>={WA:'America/Los_Angeles',OR:'America/Los_Angeles',NV:'America/Los_Angeles',AZ:'America/Phoenix'};
const evidence:Record<string,string>={
 id_timber_road:'IDFG Large Tracts road on private timberland. Follow the agreement, posted signs and current closures.',
 id_timber_area:'IDFG Large Tracts property. Motor vehicles must stay on designated routes.',
 id_legacy:'Forest Legacy conservation area. Verify entry and vehicle permission separately.',
 mt_trust:'DNRC lists access by easement to this tract. The road location and permitted vehicle use must be checked separately.',
 lincoln_old:'Lincoln County road petition record matched to county ownership. Check current signs and travel rules.',
 bonner:'Bonner County street ownership. Blue requires matching county maintenance.',
 fs_basic:'Forest Service inventory lists public vehicle use. No digital motor vehicle map here. Check district travel rules and closures before driving.',
 fs_access:'Forest Service easement. Check the recorded terms with the district before entering. Vehicle use is not established.',
 lincoln:'Lincoln County road ownership. Blue requires a matching Montana DOT road.',
 beaverhead:'Beaverhead County active road inventory. Check signs and current conditions.',
 king:'King County public street or right of way maintained by Road Services.',
 yakima:'Yakima County road log matched to a public vehicle route.',
 flathead:'Flathead County road designation. Check posted restrictions.',
 missoula:'Missoula County road access record. Check posted restrictions.',
 itd_hpms:'Idaho highway inventory · public highway agency. Check current restrictions.',
 mt_travel:'Montana travel inventory matched to public road ownership. Check access and seasonal limits.',
 kittitas_log:'Kittitas road log matched to public vehicle routes.',
 bannock_public:'Bannock County public access road. Check any recorded conditions.',
 bannock_private:'Bannock County lists private ownership and no public access. Check for conflicting records.',
 ada_local:'Ada County platted street. Blue requires a matching public route.',
 ada_private:'Ada County private-road record. Gray indicates conflicting evidence.',
 wa_dnr_public:'Washington DNR year-round route. Gray indicates a conflict or possible Green Dot restrictions.',
 skamania:'Skamania County public or private road inventory.',
 mt_local:'Montana DOT local road. Blue requires matching public ownership in the state road file. Check posted restrictions.',
 usgs_highway:'Signed Interstate, U.S. or state highway.',
 usgs_county:'Has a county road number. A number alone does not verify access.',
 usgs_private:'The Census Bureau maps this as a private road. That is not a legal ruling; ask the county or landowner.',
};

function monthDay(state:StateCode, now:Date) {
 return localMonthDay(now,timeZones[state]??'America/Denver');
}

export function RegionalRoads({map,open,state}:{map:MlMap|null;open:boolean;state:StateCode}) {
 const [ready,setReady]=useState(false),[trails,setTrails]=useState(false),[easements,setEasements]=useState(false),[closures,setClosures]=useState(true);
 const [otherTrails,setOtherTrails]=useState(false),[access,setAccess]=useState(state==='MT');
 const [fsRoads,setFsRoads]=useState(true);
 const {clock,control}=useRoadDate(map,open,state);
 const {notice,sources:tileSources,seasonal}=useStateRoadTiles(map,state,source,open&&ready);
 useEffect(()=>{
  if(!map||!open)return;
  let canceled=false;
  onStyleReady(map,()=>{
   if(canceled)return;
   const anchor=map.getLayer('units-line')?'units-line':undefined;
   map.addSource(source,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
   const accessKinds=state==='MT'?['bma_area','bma_restricted','bma_closed']:['access_yes','access_agreement','id_timber_area'];
   map.addLayer({id:properties,source,type:'fill',minzoom:8,filter:['in',['get','kind'],['literal',accessKinds]],
    paint:{'fill-color':['match',['get','kind'],'bma_restricted','#e7794a','bma_closed','#de4343','#ac73f1'],
     'fill-opacity':['match',['get','kind'],'bma_restricted',0.45,'bma_closed',0.45,0.2]},layout:{visibility:'none'}},anchor);
   map.addLayer({id:propertyRoutes,source,type:'line',minzoom:9,filter:['==',['get','kind'],'bma_route'],
    paint:bmaRoutePaint(),layout:{visibility:'none'}},anchor);
   map.addLayer({id:propertyPoints,source,type:'circle',minzoom:9,filter:['==',['get','kind'],'bma_point'],
    paint:{'circle-radius':5,'circle-color':['match',['get','CLASS'],['Sign-in Box','Parking Sign-in Box'],'#ffcc52','Parking Area','#5fd1ff','#dfadff'],
     'circle-stroke-color':'#222','circle-stroke-width':1.5},layout:{visibility:'none'}},anchor);
   map.addLayer({id:trail,source,type:'line',minzoom:9,filter:['any',['all',['==',['get','kind'],'id_timber_road'],['==',['get','ACCESSSTAT'],'ATV Only']],blmSmall,['all',['==',['get','kind'],'fs_trail'],
    ['!=',['get','accessClass'],0],['any',['==',['get','atv'],'open'],['==',['get','motorcycle'],'open']]]],
    paint:{'line-width':2.5,'line-color':'#d998f4','line-dasharray':[2,1]},layout:{visibility:'none'}},anchor);
   map.addLayer({id:mappedTrail,source,type:'line',minzoom:9,filter:['==',['get','kind'],'usgs_trail'],
    paint:{'line-width':1.5,'line-color':'#eee2aa','line-dasharray':[2,1]},layout:{visibility:'none'}},anchor);
   map.addLayer({id:easement,source,type:'line',minzoom:9,filter:['==',['get','kind'],'easement_line'],
    paint:{'line-width':3,'line-color':'#39e180','line-dasharray':[1,1]},layout:{visibility:'none'}},anchor);
   map.addLayer({id:easementArea,source,type:'fill',minzoom:9,filter:['in',['get','kind'],['literal',['easement_area','fs_access','id_legacy','mt_trust']]],
    paint:{'fill-opacity':0.24,'fill-color':'#39e180'},layout:{visibility:'none'}},anchor);
   const canvas=document.createElement('canvas');
   canvas.width=20;canvas.height=20;
   const ctx=canvas.getContext('2d');
   if(ctx){
    ctx.beginPath();ctx.moveTo(4,4);ctx.lineTo(16,16);ctx.moveTo(16,4);ctx.lineTo(4,16);
    ctx.lineCap='round';ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.stroke();
    ctx.strokeStyle='#be0018';ctx.lineWidth=3;ctx.stroke();
    map.addImage(closure,ctx.getImageData(0,0,20,20),{pixelRatio:2});
    map.addLayer({id:closure,source,type:'symbol',minzoom:10,filter:['==',['get','kind'],'dnr_closure'],
     layout:{'symbol-placement':'line','symbol-spacing':60,'icon-image':closure,'icon-allow-overlap':true,'icon-ignore-placement':true}},anchor);
   }
   setReady(true);
  });
  return()=>{
   canceled=true;setReady(false);
   for(const id of [closure,trail,mappedTrail,easement,easementArea,forestRights,properties,propertyRoutes,propertyPoints])if(map.getLayer(id))map.removeLayer(id);
   if(map.getSource(forestRights))map.removeSource(forestRights);
   removeRoadConfidence(map,state);
   if(map.getSource(source))map.removeSource(source);
   if(map.hasImage(closure))map.removeImage(closure);
  };
 },[map,state,open]);
 useEffect(()=>{
  if(!map||!ready)return;
  if(easements&&!['ID','MT','WA'].includes(state)&&!map.getSource(forestRights)){
   map.addSource(forestRights,{type:'geojson',data:'/road-facilities/'+state.toLowerCase()+'-rights.geojson',tolerance:0.1});
   map.addLayer({id:forestRights,source:forestRights,type:'fill',minzoom:9,
    paint:{'fill-opacity':0.28,'fill-color':'#39e180','fill-outline-color':'#158842'}},easementArea);
  }
  for(const [id,on] of [[trail,trails],[mappedTrail,otherTrails],[easement,easements],[easementArea,easements],[forestRights,easements],
   [properties,access],[propertyRoutes,access],[propertyPoints,access],[closure,closures]] as const)
   if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'visible':'none');
  let previousFilter='';
  const updateClosure=()=>{
   if(!map.getLayer(closure)||!closures)return;
   const [month,day]=monthDay(state,clock);
   const closedRoads=new Set<string>(),closedTrails=new Set<string>();
   for(const p of seasonal){
    if(goldCreekClosure(state,p,clock)==='approach')closedRoads.add(String(p.source_id));
    if(p.kind!=='fs_road'&&p.kind!=='fs_trail')continue;
    const vehicle=p.accessClass===0;
    if((vehicle?fsRoads:trails)&&mvumVehicleStatus(p,vehicle?fullSize:['motorcycle','atv'],month,day)==='closed')
     (p.kind==='fs_road'?closedRoads:closedTrails).add(String(p.source_id));
   }
   const filter:maplibregl.FilterSpecification=['any',
    ['all',['==',['get','kind'],'dnr_closure'],['!=',['get','ROAD_PUBLIC_ACCESS_LBL'],'Year-Round']],
    ['==',['get','kind'],'dnrc_closure'],
    ['all',['==',['get','kind'],'id_timber_road'],['==',['get','ACCESSSTAT'],'Closed']],
    ['all',['==',['get','kind'],'bma_route'],['==',['get','CLASS'],'Closed Road'],['literal',access]],
    ['all',['==',['get','kind'],'fs_road'],['in',['get','source_id'],['literal',[...closedRoads].sort()]]],
    ['all',['==',['get','kind'],'fs_trail'],['in',['get','source_id'],['literal',[...closedTrails].sort()]]],
   ];
   const signature=JSON.stringify(filter);
   if(signature===previousFilter)return;
   previousFilter=signature;
   map.setFilter(closure,filter);
   map.moveLayer(closure,map.getLayer('units-line')?'units-line':undefined);
  };
  updateClosure();
 },[map,ready,state,trails,otherTrails,easements,closures,access,clock,fsRoads,seasonal]);
 useEffect(()=>{
  if(!map||!ready)return;
  const sources:Record<string,string>={fs_access:forestSource,...tileSources};
  const click=(event:MapMouseEvent)=>{
   if(facilityPopup(map,event))return;
   if(adminRoadPopup(map,event))return;
   const visible=[closure,propertyPoints,propertyRoutes,...roadConfidenceIds(state),trail,mappedTrail,easement,easementArea,forestRights,properties]
    .filter(id=>map.getLayer(id)&&map.getLayoutProperty(id,'visibility')!=='none');
   const hits=visible.length?roadHits(map,event.point,visible):[];
   const feature=hits[0];
   const timber=state==='MT'?hits.find(hit=>hit.properties.kind==='bma_area'&&timberNote(hit.properties)):undefined;
   if(!feature){showBlmRules(map,event);return;}
   const p=feature.properties;
   const name=validName.map(key=>p[key]).find(Boolean)??validId.map(key=>p[key]).find(Boolean)??'Mapped route';
   const content=document.createElement('div');
   content.style.color='#222';content.style.whiteSpace='pre-line';
   const [month,day]=monthDay(state,clock);
   const winter=goldCreekClosure(state,p,clock);
   const warning=ownershipWarning(state,p);
   const dates=winter?'':mvumWindowNote(p,month,day);
   const datedClosure=mvumClosureLabel(p,month,day);
   const caption=winter?'Gold Creek Pond closed to visitors · Dec 1, 2026 through Mar 31, 2027':
    datedClosure?datedClosure:feature.layer.id===closure?'Closed to vehicles under published rules':
    warning?'Check vehicle access':p.kind==='fs_access'?'Forest Service easement':p.kind==='easement_line'||p.kind==='easement_area'?'BLM access record · check the grant for vehicle rights and crossing limits':p.kind==='id_legacy'?'Conservation easement · check permission':p.kind==='mt_trust'?'Trust parcel · easement route not shown':p.kind.startsWith('bma_')?'FWP Block Management · property rules apply':
    (p.kind.startsWith('access_')||p.kind==='id_timber_area')?'Idaho access agreement · property rules apply':feature.layer.id===trail?'Smaller motorized trail':
    feature.layer.id===mappedTrail?'Mapped trail · check travel rules':roadClasses[p.accessClass]?.label??'Recorded access easement';
   const localLink=p.kind==='itd_hpms'&&Number(p.Ownership)===25;
   content.textContent=[name,caption,warning,p.countySource&&p.countySource+' lists this road as private. Confirm permission before driving.',blockManagementNote(p,clock),districtNote(p),vehicleNote(p),timber && timberNote(timber.properties),p.ownershipConflict?conflictNote:localLink?'':mtRoadNote(p) || hpmsNote(p) || privateRoadNote(p) || evidence[p.kind],vehicleNote(p)?'':p.PLAN_ALLOW_MODE_TRNSPRT,p.PublicAccessNotes,p.ACCESSSTAT,p.Rd_Petitio && 'Petition reference '+p.Rd_Petitio,p.Rd_Petit_1,p.owned_by,p.oper_maint_level,p.RECORDING_NUMBER&&'Recording reference · '+p.RECORDING_NUMBER,localLink?'':p.Ownership,p.Designation,p.access,p.Access,p.jurisdiction,p.CLASS,
    winter?'The winter order overrides normal vehicle dates. Stay out of the closed area. Limited exemptions apply.':p.mvum_symbol_name,dates,dates?'Check posted signs and current orders.':'',p.RESTRICTIONS].filter(Boolean).join('\n');
   if(winter){
    const link=document.createElement('a');
    link.href=goldCreekOrder;link.target='_blank';link.rel='noopener noreferrer';
    link.textContent='Closure map and exemptions · 06-17-03-2026-49';
    content.append(document.createElement('br'),link);
   }
   let propertyUrl=p.kind.startsWith('id_timber_')?'https://idfg.idaho.gov/access/large-tracts/maps':'';
   if(p.kind==='access_yes'&&/^\d+$/.test(String(p.ID)))propertyUrl=`https://idfg.idaho.gov/ifwis/huntplanner/yes/property/${p.ID}`;
   const pdf=p.kind.startsWith('bma_')?p.PDFMAP:timber?.properties.PDFMAP??p.PDFMAP;
   if(state==='MT'&&typeof pdf==='string'){
    try{const url=new URL(pdf);if(url.protocol==='https:'&&url.hostname==='fwp.mt.gov'&&url.pathname.toLowerCase().endsWith('.pdf'))propertyUrl=url.href;}catch{}
   }
   if(propertyUrl){
    const link=document.createElement('a');link.href=propertyUrl;link.target='_blank';link.rel='noopener noreferrer';
    link.textContent='Open property map and rules';content.append(document.createElement('br'),link);
   }
   appendAccessContext(content,p,hits,sources);
   appendRoadSource(content,sources[p.kind],p.source_id,p,event.lngLat);
   if(state==='MT'&&hits.some(hit=>['lincoln','lincoln_old'].includes(hit.properties.kind))){
    const sheets=lincolnSheets(event.lngLat.lng,event.lngLat.lat);
    if(sheets.length){
     const details=document.createElement('details');
     const summary=document.createElement('summary');
     summary.textContent='Lincoln County road atlas · 2025';
     details.append(summary,document.createTextNode('Location reference only. Check access separately. PDF · 20 MB'));
     for(const {sheet,url} of sheets){
      const link=document.createElement('a');
      link.href=url;link.target='_blank';link.rel='noopener noreferrer';
      link.textContent='Sheet '+sheet+' (PDF page '+(sheet+4)+')';
      details.append(document.createElement('br'),link);
     }
     content.append(details);
    }
   }
   if(!p.kind.startsWith('bma_')&&!p.kind.startsWith('access_')){
    const street=document.createElement('a');
    street.href=`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${event.lngLat.lat},${event.lngLat.lng}`;
    street.target='_blank';street.rel='noopener noreferrer';street.textContent='View location in Google Street View';
    content.append(document.createElement('br'),street);
   }
   showBlmRules(map,event,content);
   new maplibregl.Popup({className:'road-popup',maxWidth:'320px'}).setLngLat(event.lngLat).setDOMContent(content).addTo(map);
  };
  map.on('click',click);
  return()=>{map.off('click',click);};
 },[map,ready,state,tileSources,clock]);
 if(!open)return null;
 return <section className="card" style={{margin:'12px 0'}}>
  <details className="map-control-group">
   <summary>Roads, trails and access</summary>
   {control}
   <RoadConfidence map={map} ready={ready} source={source} state={state} beforeLayer={state==='MT'?propertyRoutes:undefined} onPublicChange={setFsRoads}/>
   <div style={{display:'grid',gap:6}}>
    {(state==='ID'||state==='MT')&&<label><input type="checkbox" checked={access} onChange={event=>setAccess(event.target.checked)}/> {state==='MT'?'FWP Block Management routes, access points and property rules':'Access Yes! and timber agreements'}</label>}
    {state==='MT'&&access&&<BmaRouteKey/>}
    <label><input type="checkbox" checked={trails} onChange={event=>setTrails(event.target.checked)}/> Smaller motorized trails · ATV / motorcycle</label>
    <label><input type="checkbox" checked={otherTrails} onChange={event=>setOtherTrails(event.target.checked)}/> Mapped trails · check hiking, bike and motorized rules</label>
    <label><input type="checkbox" checked={easements} onChange={event=>setEasements(event.target.checked)}/> {state==='ID'?'BLM, Forest Service and Forest Legacy areas':state==='MT'?'BLM, Forest Service and trust land easements':'BLM and Forest Service access easements'}</label>
    <label><input type="checkbox" checked={closures} onChange={event=>setClosures(event.target.checked)}/> Red X · seasonal and other vehicle closures</label>
   </div>
   <details className="small"><summary>Agency sources and coverage</summary>
    {['CO','WY','UT','OR','AZ','NM','NV'].includes(state)&&<p>State highways and local roads include state-reported public roads from the <a href="https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/HPMS_National_2024_FullJoin_FHWA/FeatureServer/0" target="_blank" rel="noreferrer">2024 Federal Highway Administration inventory</a>. Coverage is incomplete. Check signs and current closures.</p>}
    {state!=='WA'&&<p>Gray BLM roads may be open to off-highway vehicles without a confirmed full-size vehicle designation. They do not reduce the orange remote area unless another verified route overlaps.</p>}
    {state==='ID'&&<p>Blue includes private timber roads IDFG marks open by agreement. Check <a href="https://idfg.idaho.gov/access/large-tracts/maps">Large Tracts travel rules</a>. Forest Legacy areas alone do not grant entry.</p>}
    {state==='WA'&&<p>For road dedications and surveys, check the <a href="https://kingcounty.gov/en/dept/local-services/transit-transportation-roads/roads-and-bridges/maps-and-records">King County Map and Record Center</a>. Check for later changes before using a historic right of way.</p>}
    {easements&&<p className="small">Green shows mapped access records. Check the recorded terms for the exact crossing, who may use it and whether vehicles are allowed.</p>}
    {state==='MT'&&<p>Trust areas show parcels with recorded access by road easement. Check <a href="https://gis.dnrc.mt.gov/images/TLMD/FAQ.pdf">DNRC travel rules</a> before driving. Confirm older petition references with <a href="https://lincolncountymt.us/road-crew-home/road-crew-home-2/">Lincoln County Roads</a>.</p>}
    {(state==='WA'||state==='MT')&&<p>Where the digital motor vehicle map is missing, blue can include roads the Forest Service lists for public vehicles. Check district travel rules and current signs. Green easements can have separate conditions on entry and driving.</p>}
    <p>Blue includes signed highways and routes supported by public road inventories. Local records can be incomplete. Periwinkle marks numbered county roads without a verified designation. Private roads come from agency records, or from Census private-road codes that no public record contradicts. Many private roads are not marked in any source, so an unknown road may be private. Routes and closures can vary by date, vehicle and location.</p>
   </details>
  </details>
  {notice&&<p className="small muted" role="status">{notice}</p>}
 </section>;
}
