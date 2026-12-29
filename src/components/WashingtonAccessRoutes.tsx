'use client';
import {facilityPopup} from './RoadFacilities';
import {roadHits} from '@/lib/roadHits';
import {useRoadDate} from './useRoadDate';
import {useSeasonalLayer} from './useSeasonalLayer';
import signs from '../../data/king-private-signs.json';
import {goldCreekClosure,goldCreekOrder,ownershipWarning} from '@/lib/roadReview';
import {mvumClosureLabel,mvumWindowNote,localMonthDay} from '@/lib/mvumSeason';
import {useEffect,useRef,useState} from 'react';
import maplibregl,{type Map as MapLibreMap} from 'maplibre-gl';
import {onStyleReady} from '@/lib/basemap';
import {RoadConfidence,appendAccessContext,appendRoadSource,roadConfidenceIds,removeRoadConfidence,waClosedRoad} from './RoadConfidence';
import {useStateRoadTiles} from './useStateRoadTiles';
import {wa340AccessPoints,wa340RoadStatus} from '@/lib/wa340Access';
import maps from '../../data/wa-green-dot-sheets.json';
import meta328 from '../../data/wa-access-328-meta.json';
import meta329 from '../../data/wa-access-329-meta.json';
import meta334 from '../../data/wa-access-334-meta.json';
import meta340 from '../../data/wa-access-340-meta.json';
const metadata:Record<string,{fetched:string;sources:Record<string,string>}>={'328':meta328,'329':meta329,'334':meta334,'340':meta340};

// Georeferenced crops of the May 2026 DNR cooperative road management maps.
type MapName=keyof typeof maps;
const layers=['wa-access-county','wa-access-private','wa-access-wsdot','wa-access-dnr','wa-access-gates','wa-access-fs','wa-access-trail','wa-access-usgs','wa-access-easement','wa-access-historic-green','wa-access-usgs-trail','wa-dnr-closed-road','wa-access-easement-area'];
const closureLayer=layers[11], closureIcon='wa-dnr-closure-x';
const murrayRoads='wa-murray-road-status';
const seasonalLayer='wa-naneum-seasonal-closure';
const jeepMaps=['murray','oakcreek','ahtanum'] as const;
const jeepLayer=(sheet: MapName)=>`wa-green-jeep-${sheet}`;
const washingtonDate=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'numeric',day:'numeric'});
function naneumClosureActive(date:Date){
 const [month,day]=washingtonDate.format(date).split('/').map(Number);
 return month===3||(month===4&&day<=15);
}
const source='wa-access-roads';
const barriers='wa-road-barriers';
const barrierRecords='https://gis.dnr.wa.gov/site3/rest/services/Transportation/Public_Forest_Roads/FeatureServer/1';
const signLayer='king-private-signs';
const goldApproach={kind:'fs_road',id:'4832142',name:'GOLD CREEK POND RD',source_id:'21096859'};
const defaultSheet:Record<string,MapName>={'328':'naneum','329':'quilomene','334':'quilomene','340':'murray','342':'oakcreek','368':'ahtanum'};
const label:Record<string,string>={fs_basic:'Forest Service public vehicle inventory · check district travel rules and closures',fs_access:'Forest Service easement · check recorded terms before entering or driving',king:'King County maintained public road',yakima:'Yakima County road log matched to public vehicle routes',wa_dnr_public:'Washington DNR year-round road · check Green Dot restrictions',skamania:'Skamania County road inventory',county:'Kittitas County road record',county_private:'Kittitas County private road record',wsdot:'Washington transportation road record',dnr:'DNR road record',dnr_gate:'DNR gate or road barrier record',fs_road:'Forest Service motor vehicle map road',fs_trail:'Forest Service motor vehicle map trail',usgs_road:'USGS mapped road',usgs_highway:'Signed highway',usgs_county:'Numbered county road · likely public',usgs_private:'Private road on Census maps · not a legal ruling',usgs_trail:'USGS mapped trail',easement:'BLM access record',green_2022:'Historical DNR Green Dot record (2022)'};
const txt=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v).trim():'';
export function WashingtonAccessRoutes({map,unit,open}:{map:MapLibreMap|null;unit:string;open:boolean}) {
 const pilot=metadata[unit];
 const manastash=unit==='340';
 const [showPoints,setShowPoints]=useState(true);
 const activePopup=useRef<maplibregl.Popup|null>(null);
 const [roads,setRoads]=useState(false),[greenRoads,setGreenRoads]=useState(false),[trails,setTrails]=useState(false),[gates,setGates]=useState(true),[easements,setEasements]=useState(false),[historic,setHistoric]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState('');
 const [inventory,setInventory]=useState(true),[jeep,setJeep]=useState(true),[closures,setClosures]=useState(true);
 const [showSigns,setShowSigns]=useState(true);
 const {clock,control,current}=useRoadDate(map,open,'WA');
 const seasonalActive=naneumClosureActive(clock);
 const winterActive=Boolean(goldCreekClosure('WA',goldApproach,clock));
 const [fsRoads,setFsRoads]=useState(true);
 const [mapName,setMapName]=useState<MapName|'none'>(defaultSheet[unit]??'none');
 const regional=useStateRoadTiles(map,'WA',source,open&&ready,pilot?`/washington-access/${unit}.geojson`:undefined);
 useSeasonalLayer(map,ready,source,closureIcon,clock,closures&&fsRoads,closures&&trails,regional.seasonal);
 const regionalSources=useRef(regional.sources);
 regionalSources.current=regional.sources;
 useEffect(()=>{setMapName(defaultSheet[unit]??'none');},[unit]);
 useEffect(()=>{
  if(!map||!open)return;let cancelled=false;
  const click=(e:maplibregl.MapMouseEvent)=>{
   if(facilityPopup(map,e))return;
   const sign=map.getLayer(signLayer)&&map.getLayoutProperty(signLayer,'visibility')==='visible'
     ?roadHits(map,e.point,[signLayer])[0]?.properties:undefined;
   if(sign){
    const content=document.createElement('div');
    content.style.color='#222';content.style.whiteSpace='pre-line';
    content.textContent=[sign.sign,sign.street,'King County sign location. Check which entrance the sign faces. It does not mark the full road as private.'].filter(Boolean).join('\n');
    const link=document.createElement('a');
    link.href='https://gismaps.kingcounty.gov/arcgis/rest/services/Roads/KingCo_Roads/MapServer/2/query?'+new URLSearchParams({where:'SignID = '+Number(sign.id),outFields:'*',returnGeometry:'false',f:'pjson'});
    link.target='_blank';link.rel='noopener noreferrer';link.textContent='King County sign '+sign.id;
    content.append(document.createElement('br'),link);
    activePopup.current?.remove();
    activePopup.current=new maplibregl.Popup({className:'road-popup',maxWidth:'280px'}).setLngLat(e.lngLat).setDOMContent(content).addTo(map);
    return;
   }
   const available=[...layers,...roadConfidenceIds('WA')].filter(id=>map.getLayer(id)&&map.getLayoutProperty(id,'visibility')!=='none');
   const hits=available.length?roadHits(map,e.point,available):[];
   const closed=manastash?hits.find(hit=>hit.layer.id===closureLayer||hit.layer.id===layers[4]):undefined;
   const official=manastash&&map.getLayer(murrayRoads)&&map.getLayoutProperty(murrayRoads,'visibility')!=='none'
    ?roadHits(map,e.point,[murrayRoads])[0]:undefined;
   const hit=hits.find(item=>item.layer.id===layers[4])??closed??official??hits[0];
   const p=hit?.properties;if(!p)return;
   const kind=txt(p.kind),fields:Record<string,string>={oper_maint_level:'Vehicle suitability',FULLNAME:'Road',RoadName:'Road',StateRouteNumber:'State route',RouteID:'Route',RoadNumber:'County road number',ROAD_NM:'Road',name:'Name',id:'Route',ROAD_NO:'Route',ROAD_STATUS_LBL:'DNR condition',ROAD_PUBLIC_ACCESS_LBL:'DNR access',RDBARR_LBL:'Barrier type',RDBARR_STATUS_LBL:'Barrier status',GATE_OWN_NM:'Barrier owner',ROADCLASS:'County road class',OWNEDBY:'County owner',MAINTBY:'Maintained by',ROADSURFACE:'Surface',Jurisdiction:'Jurisdiction',mvum_symbol_name:'Forest Service designation',passengervehicle_datesopen:'Passenger vehicle open dates',highclearancevehicle_datesopen:'High-clearance open dates',motorcycle_datesopen:'Motorcycle open dates',atv_datesopen:'ATV open dates',RESTRICTIONS:'Easement restrictions',RECORDING_LOCATION:'Recorded at',RECORDING_NUMBER:'Record number',SEASONAL:'Seasonal flag'};
   const content=document.createElement('div');content.style.whiteSpace='pre-line';content.style.color='#222';
   const winter=goldCreekClosure('WA',p,current.current);
   const dates=winter?'':mvumWindowNote(p,...localMonthDay(current.current,'America/Los_Angeles'));
   const lines=Object.entries(fields).filter(([key])=>!dates||!key.endsWith('_datesopen')||String(p[key.replace('_datesopen','')]).toLowerCase()!=='open').map(([key,name])=>txt(p[key])?`${name}: ${txt(p[key])}`:'').filter(Boolean);
   const title=p.countySource?p.countySource+' lists this road as private. Confirm permission before driving.':p.ownershipConflict?'Ownership record overlaps a public vehicle route. Check access and signs.':kind==='kittitas_log'?'Kittitas County road log':kind.startsWith('murray_')?'L.T. Murray Green Dot map · May 2026':label[kind]??(kind.startsWith('wsdot_state_')?'WSDOT State Highway System':kind==='wa_county_public'?'Washington County Road Administration Board public road':kind.startsWith('usgs_')?'USGS mapped road':'Agency map record');
   const status=kind==='dnr_gate'?'DNR barrier record · check conditions on site. Status does not update with the travel date.':mvumClosureLabel(p,...localMonthDay(current.current,'America/Los_Angeles'))||
    (manastash?wa340RoadStatus(p,hit.layer.id,current.current):undefined);
   if(status){const heading=document.createElement('strong');heading.textContent=status;content.append(heading,document.createElement('br'));}
   if(winter){
    content.textContent='Gold Creek Pond closed to visitors · Dec 1, 2026 through Mar 31, 2027. The winter order overrides normal road dates. Limited exemptions apply.';
    const link=document.createElement('a');
    link.href=goldCreekOrder;link.target='_blank';link.rel='noopener noreferrer';
    link.textContent='Closure map and exemptions · 06-17-03-2026-49';
    content.append(document.createElement('br'),link);
   }else content.append([title,ownershipWarning('WA',p),p.RdPubPvt,...lines,dates,'Check current agency maps, orders and posted signs.'].filter(Boolean).join('\n'));
   appendAccessContext(content,p,hits,{...regionalSources.current,...pilot?.sources});
   appendRoadSource(content,kind==='dnr_gate'?barrierRecords:kind.startsWith('murray_')?maps.murray.url:pilot?.sources[kind]??regionalSources.current[kind],p.source_id,p,e.lngLat);
   const street=document.createElement('a');street.href=`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${e.lngLat.lat},${e.lngLat.lng}`;street.target='_blank';street.rel='noopener noreferrer';street.textContent='View Google Street View';content.append(document.createElement('br'),street,document.createTextNode(' (coverage varies; imagery does not establish access).'));
   activePopup.current?.remove();
   activePopup.current=new maplibregl.Popup({className:'road-popup',maxWidth:'280px'}).setLngLat(e.lngLat).setDOMContent(content).addTo(map);
  };
  const onError=(e:maplibregl.ErrorEvent)=>{const id=(e as maplibregl.ErrorEvent&{sourceId?:string}).sourceId;if(id===source||id===seasonalLayer||id?.startsWith('wa-official-')||id?.startsWith('wa-green-'))setError('An access map or road layer could not be loaded.');};map.on('error',onError);
  onStyleReady(map,()=>{if(cancelled)return;try{
   map.addSource(source,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
   if(manastash){
    map.addSource(murrayRoads,{type:'geojson',data:'/washington-access/maps/murray-road-status.geojson'});
    map.addLayer({id:murrayRoads,source:murrayRoads,type:'line',layout:{visibility:'none','line-cap':'round'},
     paint:{'line-color':'#00d1e9','line-opacity':0.01,'line-width':10}},'units-line');
   }
   for(const [key,m] of Object.entries(maps)){const coordinates=m.coordinates as unknown as [[number,number],[number,number],[number,number],[number,number]];map.addSource(`wa-official-${key}`,{type:'image',url:`/washington-access/maps/${key}.png`,coordinates});map.addLayer({id:`wa-official-${key}`,type:'raster',source:`wa-official-${key}`,paint:{'raster-opacity':0.90},layout:{visibility:'none'}},'units-line');map.addSource(`wa-green-blue-${key}`,{type:'image',url:`/washington-access/maps/${key}-green-2026.png`,coordinates});map.addLayer({id:`wa-green-blue-${key}`,type:'raster',source:`wa-green-blue-${key}`,paint:{'raster-opacity':1},layout:{visibility:'none'}},'units-line');}
   for(const sheet of jeepMaps){
    const id=jeepLayer(sheet),coordinates=maps[sheet].coordinates as unknown as [[number,number],[number,number],[number,number],[number,number]];
    map.addSource(id,{type:'image',url:`/washington-access/maps/${sheet}-jeep-2026.png`,coordinates});
    map.addLayer({id,type:'raster',source:id,layout:{visibility:'none'}},'units-line');
   }
   map.addSource(seasonalLayer,{type:'image',url:'/washington-access/maps/naneum-seasonal-closure-2026.png',coordinates:maps.naneum.coordinates.map(point=>[...point]) as [[number,number],[number,number],[number,number],[number,number]]});
   map.addLayer({id:seasonalLayer,type:'raster',source:seasonalLayer,layout:{visibility:'none'}},'units-line');
   const add=(layer:maplibregl.AddLayerObject)=>map.addLayer(layer,'units-line');
   for(const [id,kind,color,width] of [[layers[0],'county','#03c6ed',2],[layers[1],'county_private','#b7b7b7',3],[layers[2],'wsdot','#03c6ed',2],[layers[3],'dnr','#b7b7b7',2],[layers[5],'fs_road','#03c6ed',3],[layers[6],'fs_trail','#e16cfa',3],[layers[7],'usgs_road','#03c6ed',2],[layers[8],'easement','#39e180',4],[layers[10],'usgs_trail','#b7b7b7',3]] as [string,string,string,number][])add({id,type:'line',source,filter:kind==='easement'?['in',['get','kind'],['literal',['easement','easement_line','easement_area','fs_access']]]:kind==='usgs_road'?['in',['get','kind'],['literal',['usgs_road','usgs_interstate','usgs_us_highway','usgs_state_highway']]]:['==',['get','kind'],kind],paint:{'line-color':color,'line-width':width,...(kind==='fs_trail'||kind==='usgs_trail'||kind==='easement'?{'line-dasharray':[2,1]}:{})},layout:{visibility:'none'}});
   add({id:layers[12],type:'fill',source,minzoom:9,
    filter:['in',['get','kind'],['literal',['fs_access','easement_area']]],
    paint:{'fill-color':'#39e180','fill-opacity':0.24},layout:{visibility:'none'}});
   map.addSource(barriers,{type:'geojson',data:'/road-facilities/wa-barriers.geojson'});
   add({id:layers[4],type:'circle',source:barriers,minzoom:10,paint:{
    'circle-radius':7,'circle-stroke-width':2,'circle-stroke-color':'#fff',
    'circle-color':['match',['get','RDBARR_STATUS_LBL'],'Closed','#ab1927','Seasonal','#a96000','Open','#17618a','#555c64']
   },layout:{visibility:'none'}});
   add({id:layers[9],type:'line',source,filter:['all',['==',['get','kind'],'green_2022'],['in',['get','GREENDOT_STATUS'],['literal',[10,20,22]]]],paint:{'line-color':'#52e15e','line-width':3,'line-dasharray':[2,1]},layout:{visibility:'none'}});
   const canvas=document.createElement('canvas');canvas.width=20;canvas.height=20;
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
   ctx.beginPath();ctx.moveTo(4,4);ctx.lineTo(16,16);ctx.moveTo(16,4);ctx.lineTo(4,16);
   ctx.lineCap='round';ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.stroke();
   ctx.strokeStyle='#be0018';ctx.lineWidth=3;ctx.stroke();
   if(!map.hasImage(closureIcon))map.addImage(closureIcon,ctx.getImageData(0,0,20,20),{pixelRatio:2});
   map.addSource(signLayer,{type:'geojson',data:{type:'FeatureCollection',features:signs.map(({lng,lat,...properties})=>({
    type:'Feature',properties,geometry:{type:'Point',coordinates:[lng,lat]},
   }))}});
   add({id:signLayer,type:'circle',source:signLayer,minzoom:12,paint:{'circle-radius':6,'circle-color':'#ee6375','circle-stroke-width':2,'circle-stroke-color':'#fff'}});
   add({id:closureLayer,type:'symbol',source,filter:waClosedRoad,minzoom:11,
    layout:{'symbol-placement':'line','symbol-spacing':65,'icon-image':closureIcon,'icon-allow-overlap':true,'icon-ignore-placement':true,visibility:'none'}});
   map.moveLayer(layers[1],'units-line');
   map.on('click',click);setReady(true);
  }catch{setError('Washington access layers could not be loaded.');}});
  return()=>{cancelled=true;setReady(false);map.off('click',click);map.off('error',onError);activePopup.current?.remove();if(map.getLayer(signLayer))map.removeLayer(signLayer);if(map.getSource(signLayer))map.removeSource(signLayer);if(map.getLayer(murrayRoads))map.removeLayer(murrayRoads);if(map.getSource(murrayRoads))map.removeSource(murrayRoads);for(const id of [...layers].reverse())if(map.getLayer(id))map.removeLayer(id);if(map.getSource(barriers))map.removeSource(barriers);for(const key of Object.keys(maps))for(const id of [`wa-official-${key}`,`wa-green-blue-${key}`]){if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}for(const sheet of jeepMaps){const id=jeepLayer(sheet);if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}if(map.getLayer(seasonalLayer))map.removeLayer(seasonalLayer);if(map.getSource(seasonalLayer))map.removeSource(seasonalLayer);removeRoadConfidence(map,'WA');if(map.getSource(source))map.removeSource(source);if(map.hasImage(closureIcon))map.removeImage(closureIcon);};
 },[map,open,pilot,manastash]);
 useEffect(()=>{
  if(!map||!ready||!manastash||!map.getLayer(murrayRoads))return;
  map.setLayoutProperty(murrayRoads,'visibility',mapName==='murray'&&(greenRoads||jeep)?'visible':'none');
  map.setFilter(murrayRoads,['in',['get','kind'],['literal',[
   ...(greenRoads?['murray_green','murray_public']:[]),...(jeep?['murray_jeep']:[]),
  ]]]);
 },[map,ready,manastash,mapName,greenRoads,jeep]);
 useEffect(()=>{
  if(!map||!open||!manastash||!showPoints)return;
  const markers=wa340AccessPoints.map(point=>{
   const marker=document.createElement('button');
   marker.type='button';marker.className='wa-access-marker';
   marker.textContent=point.type==='Parking'?'P':'↗';
   marker.setAttribute('aria-label',point.name+' · '+point.type);
   const content=document.createElement('div');content.style.color='#222';
   const heading=document.createElement('strong');heading.textContent=point.name;
   const detail=document.createElement('p');detail.textContent=point.detail;
   const sourceLink=document.createElement('a');sourceLink.textContent='View '+point.agency+' access details';
   sourceLink.href=point.url;sourceLink.target='_blank';sourceLink.rel='noreferrer';
   const directions=document.createElement('a');directions.textContent='Directions';
   directions.href=`https://www.google.com/maps/dir/?api=1&destination=${point.coordinates[1]},${point.coordinates[0]}`;
   directions.target='_blank';directions.rel='noreferrer';
   content.append(heading,detail,sourceLink,' · ',directions);
   marker.addEventListener('click',event=>{
    event.stopPropagation();activePopup.current?.remove();
    activePopup.current=new maplibregl.Popup({className:'road-popup',offset:18,maxWidth:'280px'}).setLngLat(point.coordinates).setDOMContent(content).addTo(map);
   });
   return new maplibregl.Marker({element:marker}).setLngLat(point.coordinates).addTo(map);
  });
  return()=>{markers.forEach(marker=>marker.remove());activePopup.current?.remove();};
 },[map,open,manastash,showPoints]);
 useEffect(()=>{if(!map||!ready)return;for(const sheet of jeepMaps){const id=jeepLayer(sheet);if(map.getLayer(id)){map.setLayoutProperty(id,'visibility',mapName===sheet&&jeep?'visible':'none');if(mapName===sheet&&jeep)map.moveLayer(id,'units-line');}}for(const key of Object.keys(maps)){const id=`wa-official-${key}`,blue=`wa-green-blue-${key}`;if(map.getLayer(id))map.setLayoutProperty(id,'visibility',mapName===key?'visible':'none');if(map.getLayer(blue)){map.setLayoutProperty(blue,'visibility',mapName===key&&greenRoads?'visible':'none');if(mapName===key&&greenRoads)map.moveLayer(blue,'units-line');}}for(const [id,on] of [[layers[0],false],[layers[1],false],[layers[2],false],[layers[3],false],[layers[4],gates],[layers[5],false],[layers[6],trails],[layers[7],false],[layers[8],easements],[layers[12],easements],[layers[9],historic],[layers[10],trails],[closureLayer,closures]] as [string,boolean][])if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'visible':'none');},[map,ready,unit,pilot,mapName,greenRoads,roads,trails,gates,easements,historic,jeep,closures]);
 useEffect(()=>{
  if(!map||!ready)return;
  if(map.getLayer(closureLayer)){
   map.setFilter(closureLayer,winterActive?['any',waClosedRoad,['all',['==',['get','kind'],'fs_road'],['==',['get','source_id'],goldApproach.source_id],['==',['get','id'],goldApproach.id],['==',['get','name'],goldApproach.name]]]:waClosedRoad);
   map.moveLayer(closureLayer,'units-line');
  }
  if(map.getLayer(signLayer)){
   map.setLayoutProperty(signLayer,'visibility',showSigns?'visible':'none');
   map.moveLayer(signLayer,'units-line');
  }
  if(map.getLayer(seasonalLayer)){
   map.setLayoutProperty(seasonalLayer,'visibility',mapName==='naneum'&&closures&&seasonalActive?'visible':'none');
   map.moveLayer(seasonalLayer,'units-line');
  }
 },[map,ready,mapName,greenRoads,roads,closures,seasonalActive,showSigns,winterActive]);
 if(!open)return null;
 return <section className="card" aria-label={`Washington ${unit==='state'?'statewide':unit} road access`} style={{margin:'12px 0'}}>
  <details className="map-control-group">
   <summary>Roads and Green Dot access{unit!=='state'&&` · Unit ${unit}`}</summary>
   <label>Official Green Dot map <select value={mapName} onChange={e=>setMapName(e.target.value as MapName|'none')}><option value="none">Off</option>{Object.entries(maps).map(([key,m])=><option key={key} value={key}>{m.label}</option>)}</select></label>
   {mapName==='ahtanum'&&<p className="small muted"><a href="https://dnr.wa.gov/forest-and-trust-lands/ahtanum-state-forest" target="_blank" rel="noreferrer">Ahtanum closures and seasonal gates</a></p>}
   {mapName!=='none'&&<label><input type="checkbox" checked={inventory} onChange={e=>setInventory(e.currentTarget.checked)}/> Show additional road inventory</label>}
   {jeepMaps.some(sheet=>sheet===mapName)&&<label style={{display:'block'}}><input type="checkbox" checked={jeep} onChange={e=>setJeep(e.currentTarget.checked)}/> <span style={{color:'#e16cfa'}}>━━</span> Designated Green Dot Jeep trails</label>}
   {control}
   <RoadConfidence map={map} ready={ready} source={source} state="WA" onAnyChange={setRoads} onPublicChange={setFsRoads} onPublicLayerChange={setGreenRoads} showInventory={mapName==='none'||inventory} officialGreenDot={mapName!=='none'}/>
   <label><input type="checkbox" checked={showSigns} onChange={e=>setShowSigns(e.target.checked)}/> <span style={{color:'#ee6375'}} aria-hidden="true">●</span> King County private road signs · zoom in</label>
   <div style={{display:'flex',flexWrap:'wrap',gap:12,marginTop:12}}>
    {manastash&&<label><input type="checkbox" checked={showPoints} onChange={e=>setShowPoints(e.currentTarget.checked)}/> Documented parking and access points</label>}
    <label><input type="checkbox" checked={trails} onChange={e=>setTrails(e.target.checked)}/> Mapped trails · check hiking, bike and motorized rules</label>
    <label><input type="checkbox" checked={closures} onChange={e=>setClosures(e.currentTarget.checked)}/> Red X · documented road closures</label>
    <label><input type="checkbox" checked={gates} onChange={e=>setGates(e.target.checked)}/> DNR gates and barriers</label>
    {gates&&<details className="small"><summary>Barrier colors · zoom in for details</summary>
     <p>Red means recorded closed, brown seasonal, blue recorded open and gray unknown. Tap a marker to check the record. A gate can change at any time and does not establish public access.</p>
    </details>}
    <label><input type="checkbox" checked={easements} onChange={e=>setEasements(e.target.checked)}/> BLM and Forest Service access records</label>
    {pilot&&<label><input type="checkbox" checked={historic} onChange={e=>setHistoric(e.target.checked)}/> Historical Green Dot GIS (2022) · not current status</label>}
   </div>
   <p className="small muted">{manastash?'Tap a road for vehicle status. P marks parking and ↗ marks an access point. ':' '}Inside Green Dot areas, follow the official map for vehicle routes and seasonal closures.</p>
   <details className="small"><summary style={{padding:'8px 0',cursor:'pointer',fontWeight:600}}>Map legend and sources</summary>
   <p className="small muted">The official 2026 map shows Green Dot routes in green and identifies public access roads, management boundaries and seasonal restrictions. Check the full map and posted signs; the overlay is approximate and does not show live closures.</p>
   <p className="small muted">Road and trail records load as you pan into neighboring units. Individual road records show their agency source.</p>
   <p className="small muted">With the public-road layer enabled, blue also traces Green Dot roads extracted from the selected 2026 agency map. Jeep trails are separate. The map image and blue tracing are approximate; seasonal closures and current orders still apply.{manastash?' The L.T. Murray overlay uses the agency route designations when tapped.':' Tapping the tracing can show an overlapping inventory record instead of the map designation.'}</p>
   <p className="small muted"><strong>Inside the Green Dot boundary:</strong> Green or blue routes allow motor vehicles subject to seasonal rules. Follow the official sheet for public-road exceptions. Other roads are closed to motor vehicles except where posted or where the sheet allows limited travel near a junction. Walking and non-motorized biking follow land access and any separate entry closures.</p>
    <p>On the Naneum sheet, red also marks the published March 1 through April 15 seasonal road closures during those dates. Red X marks a road that DNR records as closed, unless its access field says year-round. This is a road status, independent of ownership and foot access. Other Green Dot restrictions follow the official map. Some sheets allow limited travel up to 100 feet from designated junctions.</p>
    <p>Official map: green or cyan = designated Green Dot road. Purple = designated Jeep trail where mapped. Gray public-access symbols identify designated exceptions. Check the full map for the management boundary and seasonal closures. Use Land layers to see ownership separately from vehicle designations.</p>
    <p>Check <a href="https://kingcounty.gov/en/dept/local-services/transit-transportation-roads/roads-and-bridges/maps-and-records">King County road records</a> for historical dedication and survey documents.</p>
    <p>Blue shows verified public vehicle access. Gray shows unknown vehicle access. Pink shows agency-listed private roads. Follow the official Green Dot sheet inside the management boundary. Purple dashed = Forest Service smaller-vehicle trail; yellow dots = DNR barriers; dotted green = BLM or Forest Service access record. Dashed bright green is historical 2022 GIS only. Agency records do not guarantee current public access.</p>
    <p>{pilot?`Local road records were fetched ${pilot.fetched}.`:'Road records load as you pan into neighboring units.'} The Green Dot sheet is georeferenced and can have alignment offsets. County and DNR inventories include private or restricted roads. Temporary closures, conditions, and landowner permissions can change.</p>
    <p><a href="https://wdfw.wa.gov/about/wdfw-lands/green-dot" target="_blank" rel="noreferrer">WDFW Green Dot rules and maps</a> · {Object.entries(maps).map(([key,m])=><span key={key}><a href={m.url} target="_blank" rel="noreferrer">{m.label} PDF</a> · </span>)}<a href="https://data.wsdot.wa.gov/arcgis/rest/services/Shared/WSDOTPublicRoads/MapServer" target="_blank" rel="noreferrer">WSDOT roads</a> · <a href="https://crab.wa.gov/county-road-log" target="_blank" rel="noreferrer">Washington public county road log</a> · <a href="https://gis.co.kittitas.wa.us/kcgis/rest/services/COMPAS/TaxMap/MapServer" target="_blank" rel="noreferrer">Kittitas County GIS</a> · <a href="https://gis.dnr.wa.gov/site3/rest/services/Transportation/Public_Forest_Roads/FeatureServer" target="_blank" rel="noreferrer">DNR roads and gates</a></p>
   </details>
  </details>
  {(error||regional.notice)&&<p role="status">{error||regional.notice}</p>}
 </section>;
}
