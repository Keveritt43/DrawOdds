'use client';
import {showBlmRules} from './BlmRoadRules';
import {facilityPopup} from './RoadFacilities';
import {roadHits} from '@/lib/roadHits';
import {useRoadDate} from './useRoadDate';
import {useSeasonalLayer} from './useSeasonalLayer';
import {ownershipWarning} from '@/lib/roadReview';
import {adminRoadPopup} from './forestAdminRoads';
import {privateRoadNote,hpmsNote,districtNote,vehicleNote} from '@/lib/roadAccessNotes';
import {useEffect,useRef,useState} from 'react';
import maplibregl,{type Map as MapLibreMap} from 'maplibre-gl';
import {onStyleReady} from '@/lib/basemap';
import {useIdahoClosureIcon} from './IdahoSeasonalMarkers';
import {blmSmall,conflictNote,RoadConfidence,appendAccessContext,appendRoadSource,roadClasses,roadConfidenceIds,removeRoadConfidence} from './RoadConfidence';
import {useStateRoadTiles} from './useStateRoadTiles';
import {mvumClosureLabel,idahoMonthDay,mvumWindowNote} from '@/lib/mvumSeason';
import meta36 from '../../data/id36-access-meta.json';
import meta49 from '../../data/id49-access-meta.json';
import meta48 from '../../data/id48-access-meta.json';
import meta50 from '../../data/id50-access-meta.json';
import meta54 from '../../data/id54-access-meta.json';
const metadata: Record<string, {fetched:string;sources:Record<string,string>}> = {'36':meta36,'48':meta48,'49':meta49,'50':meta50,'54':meta54};
const source='id49-access';
const layers=['id49-access-fill','id49-access-outline','id49-fs-roads','id49-fs-trails','id49-blm-open','id49-blm-limited','id49-blm-closed','id49-blm-unknown','id49-easement-area','id49-easement-line','id49-county-casing','id49-county-road','id49-itd-road','id49-usgs-road','id49-usgs-trail','id49-fs-fullsize-trail','id49-blm-public-road','id49-blm-limited-road','id49-county-private','id49-blm-unclassified','id49-blm-observed-trail','id49-blm-nonmotorized'];
const blmTrailUses=['NON-MECHANIZED','NON-MOTORIZED','MOTORIZED SINGLE TRACK','ATV'];
const directions:Record<string,string>={
 '2606':'From the Highways 20 and 75 intersection, travel west 5.3 miles to Rock Creek Road, then turn north. Vehicle access is limited to Rock Creek, Hatty Gulch, East Fork Rock Creek and Glendale roads; other areas are walk-in or horseback only.',
 '5935':'From US-93, turn east on Shoshone Basin Road. Follow IDFG’s property directions for the turns onto Magic Hot Springs Road and Basin Road. Vehicles on existing roads only.',
 '5943':'From Carey: east on Highway 93 about 2 miles, north on Austin Road about 1.5 miles, then north on Little Fish Creek Road about 3 miles. For the north section, continue on Little Fish Creek Road about 3 miles, then west on a dirt road about 2 miles. Vehicles on existing roads only; no overnight camping or open fires.',
 '5940':'From Carey: east on Highway 93 about 2 miles, north on Austin Road about 1 mile, then north on Little Fish Creek Road about 2.5 miles. For the north section, continue on Little Fish Creek Road about 4.5 miles (about 0.75 miles past Little Fish Creek). No overnight camping; keep gates closed.',
 '5939':'From Carey: east on Highway 20 about 5 miles, then north on Fish Creek Road about 5 miles. Vehicles on existing roads only; no overnight camping or open fires.',
};
const unitDirections:Record<string,string[][]>={'48':[['2606','Rinker Rock Creek Ranch']], '49':[['5943','Carley Baird'],['5940','Theron Fiscus'],['5939','Telfer, Inc.']], '54':[['5935','Pleasant Valley Grazing Association']]};
const shown=(v:boolean)=>v?'visible':'none';
const text=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v).trim():'';
const date=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?new Date(v).toISOString().slice(0,10):text(v);
const yesNo=(v:unknown)=>v===1?'Yes':v===0?'No':text(v);
/** Published agency designations, not a determination of legal access. */
export function IdahoAccessRoutes({map,open,unit}:{map:MapLibreMap|null;open:boolean;unit:string}) {
 const meta=metadata[unit];
 const [roads,setRoads]=useState(true),[trails,setTrails]=useState(false),[nonmotorized,setNonmotorized]=useState(false),[unknown,setUnknown]=useState(false),[blm,setBlm]=useState(false),[blmClosed,setBlmClosed]=useState(false),[agreements,setAgreements]=useState(false),[easements,setEasements]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState('');
 const {clock,control,current}=useRoadDate(map,open,'ID');
 const icon=useIdahoClosureIcon(map,ready);
 const regional=useStateRoadTiles(map,'ID',source,open&&ready,`/idaho-access/${unit}.geojson`);
 useSeasonalLayer(map,ready,source,icon,clock,roads,trails,regional.seasonal);
 const regionalSources=useRef(regional.sources);
 regionalSources.current=regional.sources;
 useEffect(()=>{
  if(!open||!map)return;let cancelled=false;
  const onError=(event:maplibregl.ErrorEvent)=>{if((event as maplibregl.ErrorEvent&{sourceId?:string}).sourceId===source)setError('Road and trail data could not be loaded.');};
  map.on('error',onError);
  const click=(event:maplibregl.MapMouseEvent)=>{
   if(facilityPopup(map,event))return;
   if(adminRoadPopup(map,event))return;
   const available=[layers[9],layers[8],layers[2],layers[3],...layers.slice(4,8),layers[11],...layers.slice(12),layers[0],...roadConfidenceIds('ID')].filter(id=>map.getLayer(id)&&map.getLayoutProperty(id,'visibility')!=='none');
   const hits=available.length?roadHits(map,event.point,available):[];
   const hit=hits[0];const p=hit?.properties;if(!p){showBlmRules(map,event);return;}
   const kind=text(p.kind);const extra:Record<string,string>={achd_pave:'District road',itd_extra:'Idaho highway inventory',id_blm_full:'Idaho BLM vehicle route',fs_access:'Forest Service easement · check terms',id_legacy:'Forest Legacy area · verify access',bonner:'Bonner County street record',id_timber_area:'IDFG Large Tracts agreement · designated routes only',id_timber_road:'IDFG timber road · check posted restrictions'};
   const title=privateRoadNote(p)||hpmsNote(p)||extra[kind]||(p.ownershipConflict?conflictNote:kind==='itd_hpms'?'Idaho highway agency inventory':kind.startsWith('bannock_')?'Bannock County road record':kind==='ada_private'?'Ada County private road record':kind==='ada_local'?'Ada County platted street':kind==='fs_road'?'Forest Service MVUM road':kind==='fs_trail'?'Forest Service MVUM motorized trail':kind.startsWith('blm_')?'BLM managed road':kind==='blm'?'BLM route record':kind==='county_road'?'Blaine County road record':kind==='county_private'?'County record: private road or driveway':kind==='itd_highway'?'ITD State Highway System':kind==='itd_road'?'ITD Local Road Inventory':kind==='usgs_private'?'Census-mapped private road':kind==='usgs_county'?'Numbered county road':kind==='usgs_highway'?'Signed highway':kind.startsWith('usgs_')?'USGS mapped '+(kind==='usgs_trail'?'trail':'road'):kind.startsWith('easement_')?'BLM public-land access record':kind==='access_yes'?'Access Yes! property':'Idaho access agreement');
   const fields=kind.startsWith('fs_')?[["Name",p.name],["Route",p.id],["Designation",p.mvum_symbol_name],["Season",p.seasonal],["Jurisdiction",p.jurisdiction],["Forest",p.forestname]]:kind==='blm'||kind.startsWith('blm_')?[["Name",p.ROUTE_PRMRY_NM],["Route type",p.PLAN_ASSET_CLASS],["Motorized designation",p.PLAN_OHV_ROUTE_DSGNTN],["Allowed travel",p.PLAN_ALLOW_MODE_TRNSPRT],["Surface",p.OBSRVE_SRFCE_TYPE],["Observed physical suitability",p.OBSRVE_ROUTE_USE_CLASS],["Planned mode",p.PLAN_MODE_TRNSPRT],["Access restriction",p.PLAN_ACCESS_RSTRCT],["Seasonal restriction",p.PLAN_SEASON_RSTRCT_CODE],["Other restrictions",p.OHV_DSGNTN_LIM_EXPLAIN]]:[["Name",p.NAME??p.Name],["ID",p.ID],["Access begins",date(p.AccessBegin)],["Access ends",date(p.AccessEnd)],["Big game",yesNo(p.BigGame)],["Description",p.Description]];
   const managers:Record<string,string>={'1':'Blaine County','2':'Bellevue','3':'Carey','4':'East Magic','5':'Hailey','6':'Ketchum','7':'State','8':'Sun Valley','9':'Private','10':'Other'};
   const details=kind.startsWith('easement_')?[["Name",p.FEATURE_NAME],["Map label",p.MAP_LABEL],["Restrictions",p.RESTRICTIONS],["Recorded at",p.RECORDING_LOCATION],["Record number",p.RECORDING_NUMBER],["Agency unit",p.AGENCY_UNIT]]:kind==='county_road'||kind==='county_private'?[["Name",p.full_stname],["Maintained by",managers[text(p.maintby)]??text(p.maintby)],["Road class",p.local_roadclass],["Surface",p.surface],["Use restriction",p.use_res],["Local restriction",p.local_restriction],["Notes",p.comments]]:fields;
   const roadName=kind==='itd_road' ? p.itdName??hits.find(h=>h.properties.kind==='itd_road'&&h.properties.RouteID===p.RouteID&&h.properties.itdName)?.properties.itdName : undefined;
   const additional=kind==='itd_highway'?[["Route",p.RouteId],["Highway",p.SHSNumber],["Road type",p.RoadType]]:kind==='itd_road'?[["ITD road name",roadName],["Route",p.RouteID]]:kind.startsWith('usgs_')?[["Name",p.name],["Trail number",p.trailnumber],["Route type",p.trailtype],["Season",p.seasonopen],["Source",p.source_originator??p.sourceoriginator]]:details;
   const [month,day]=idahoMonthDay(current.current);
   const lines=extra[kind]||privateRoadNote(p)||hpmsNote(p)?[p.name,p.ROUTE_ID,p.ACCESSSTAT,p.RECORDING_NUMBER,p.owned_by].filter(Boolean):additional.map(([k,v])=>text(v)?`${k}: ${text(v)}`:'').filter(Boolean);
   const content=document.createElement('div');content.style.whiteSpace='pre-line';content.style.color='#222';
   const warning=ownershipWarning('ID',p);
   const access=mvumClosureLabel(p,month,day)||(warning?'Check vehicle access':roadClasses[roadConfidenceIds('ID').indexOf(hit.layer.id)]?.label);
   content.textContent=[title,access,warning,districtNote(p),vehicleNote(p)||p.PLAN_ALLOW_MODE_TRNSPRT,p.ROUTE_PRMRY_NM,p.FullName,p.PublicAccessNotes,p.StrtConcat,...lines,mvumWindowNote(p,month,day),...(kind==='blm'||kind.startsWith('blm_')?['BLM observed physical suitability describes conditions, not the legal travel designation. A non-mechanized observation is not evidence of a truck route; planned mode and allowed use can differ. Check current maps, orders and signs.']:[]),...(kind==='county_private'?['County classifies this as a private road or driveway. Public access has not been verified; do not assume permission.']:[]),...(kind==='access_yes'&&directions[text(p.ID)]?[`IDFG directions: ${directions[text(p.ID)]}`,'Directions are approximate; an exact gate is not verified.']:[]),'Check the current agency map, orders and posted signs.'].filter(Boolean).join('\n');
   if(kind==='access_yes'&&/^\d+$/.test(text(p.ID))){const link=document.createElement('a');link.href=`https://idfg.idaho.gov/ifwis/huntplanner/yes/property/${text(p.ID)}`;link.target='_blank';link.rel='noopener noreferrer';link.textContent='View current property rules';content.append(document.createElement('br'),link);}
   appendAccessContext(content,p,hits,{...regionalSources.current,...metadata[unit].sources});
   appendRoadSource(content,metadata[unit].sources[kind]??regionalSources.current[kind],p.source_id,p,event.lngLat);
   const street=document.createElement('a');street.href=`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${event.lngLat.lat},${event.lngLat.lng}`;street.target='_blank';street.rel='noopener noreferrer';street.textContent='View location in Google Street View';
   content.append(document.createElement('br'),street,document.createTextNode(' (coverage varies; imagery does not establish access).'));
   showBlmRules(map,event,content);
   new maplibregl.Popup({className:'road-popup',maxWidth:'320px'}).setLngLat(event.lngLat).setDOMContent(content).addTo(map);
  };
  onStyleReady(map,()=>{if(cancelled)return;
   try{
    if(!map.getSource(source))map.addSource(source,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
    map.addLayer({id:layers[0],type:'fill',source,filter:['in',['get','kind'],['literal',['access_yes','access_agreement','id_timber_area']]],paint:{'fill-color':'#f6d04d','fill-opacity':0.22},layout:{visibility:'none'}},'units-line');
    map.addLayer({id:layers[1],type:'line',source,filter:['in',['get','kind'],['literal',['access_yes','access_agreement','id_timber_area']]],paint:{'line-color':'#f6d04d','line-width':2,'line-dasharray':[2,2]},layout:{visibility:'none'}},'units-line');
    map.addLayer({id:layers[2],type:'line',source,filter:['==',['get','kind'],'fs_road'],paint:{'line-color':'#03c6ed','line-width':3}},'units-line');
    const fullSize=['any',['==',['get','passengervehicle'],'open'],['==',['get','highclearancevehicle'],'open']] as maplibregl.ExpressionSpecification;
    map.addLayer({id:layers[3],type:'line',source,filter:['any',blmSmall,['all',['==',['get','kind'],'id_timber_road'],['==',['get','ACCESSSTAT'],'ATV Only']],['all',['==',['get','kind'],'fs_trail'],['!',fullSize],['any',['==',['get','motorcycle'],'open'],['==',['get','atv'],'open']]]],paint:{'line-color':'#e16cfa','line-width':3,'line-dasharray':[2,1]}},'units-line');
    map.addLayer({id:layers[15],type:'line',source,filter:['all',['==',['get','kind'],'fs_trail'],fullSize],paint:{'line-color':'#03c6ed','line-width':3}},'units-line');
    map.addLayer({id:layers[16],type:'line',source,filter:['==',['get','kind'],'blm_public_road'],paint:{'line-color':'#b7b7b7','line-width':3,'line-dasharray':[2,1]}},'units-line');
    map.addLayer({id:layers[17],type:'line',source,filter:['==',['get','kind'],'blm_limited_road'],paint:{'line-color':'#b7b7b7','line-width':3,'line-dasharray':[2,1]}},'units-line');
    for(const [id,status,color] of [[layers[4],'OPEN','#b7b7b7'],[layers[5],'LIMITED','#b7b7b7'],[layers[6],'CLOSED','#b7b7b7'],[layers[7],'UNKNOWN','#b7b7b7']] as [string,string,string][]){
     const designation=['coalesce',['get','PLAN_OHV_ROUTE_DSGNTN'],'UNKNOWN'] as maplibregl.ExpressionSpecification;
     map.addLayer({id,type:'line',source,filter:['all',['==',['get','kind'],'blm'],status==='UNKNOWN'?['!', ['in',designation,['literal',['OPEN','LIMITED','CLOSED']]]]:['==',designation,status]],paint:{'line-color':color,'line-width':3}},'units-line');
    }
    map.addLayer({id:layers[8],type:'fill',source,filter:['in',['get','kind'],['literal',['easement_area','fs_access','id_legacy']]],paint:{'fill-color':'#39e180','fill-opacity':0.3}},'units-line');
    map.addLayer({id:layers[9],type:'line',source,filter:['in',['get','kind'],['literal',['easement_line','easement_area','fs_access','id_legacy']]],paint:{'line-color':'#39e180','line-width':4,'line-dasharray':[1,1]}},'units-line');
    map.addLayer({id:layers[10],type:'line',source,filter:['==',['get','kind'],'county_road'],paint:{'line-color':'#252525','line-width':5}},layers[2]);
    map.addLayer({id:layers[11],type:'line',source,filter:['==',['get','kind'],'county_road'],paint:{'line-color':'#03c6ed','line-width':2}},layers[2]);
    for(const [id,kind,color] of [[layers[12],'itd_road','#03c6ed'],[layers[13],'usgs_road','#03c6ed'],[layers[14],'usgs_trail','#b7b7b7']]) map.addLayer({id,type:'line',source,filter:kind==='usgs_road'?['in',['get','kind'],['literal',['usgs_road','usgs_interstate','usgs_us_highway','usgs_state_highway']]]:['==',['get','kind'],kind],paint:{'line-color':color,'line-width':2,...(kind==='usgs_trail'?{'line-dasharray':[2,1]}:{})}},layers[10]);
    const observedTrail=['in',['coalesce',['get','OBSRVE_ROUTE_USE_CLASS'],''],['literal',blmTrailUses]] as maplibregl.ExpressionSpecification;
    map.addLayer({id:layers[19],type:'line',source,filter:['all',['==',['get','kind'],'blm'],['in',['coalesce',['get','PLAN_ALLOW_MODE_TRNSPRT'],''],['literal',['UNK','']]],['in',['coalesce',['get','PLAN_ASSET_CLASS'],''],['literal',['NOT ASSESSED','NON-BLM','']]],['!',observedTrail]],paint:{'line-color':'#b7b7b7','line-width':2}},layers[13]);
    map.addLayer({id:layers[20],type:'line',source,filter:['all',['==',['get','kind'],'blm'],['in',['coalesce',['get','OBSRVE_ROUTE_USE_CLASS'],''],['literal',['MOTORIZED SINGLE TRACK','ATV']]]],paint:{'line-color':'#e16cfa','line-width':3,'line-dasharray':[2,1]}},'units-line');
    map.addLayer({id:layers[21],type:'line',source,filter:['all',['==',['get','kind'],'blm'],['in',['coalesce',['get','OBSRVE_ROUTE_USE_CLASS'],''],['literal',['NON-MECHANIZED','NON-MOTORIZED']]]],paint:{'line-color':'#ffdc48','line-width':3,'line-dasharray':[2,1]}},'units-line');
    // County records must stay legible when a separate BLM route overlaps them.
    map.moveLayer(layers[10],'units-line');map.moveLayer(layers[11],'units-line');
    map.addLayer({id:layers[18],type:'line',source,minzoom:12,filter:['==',['get','kind'],'county_private'],paint:{'line-color':'#b7b7b7','line-width':3,'line-dasharray':[2,1]}},'units-line');
    map.on('click',click);
    setReady(true);
   }catch{setError('Road and trail layers could not be loaded.');}
  });
  return()=>{cancelled=true;setReady(false);map.off('error',onError);map.off('click',click);for(const id of [...layers].reverse())if(map.getLayer(id))map.removeLayer(id);removeRoadConfidence(map,'ID');if(map.getSource(source))map.removeSource(source);};
 },[map,open,unit]);
 useEffect(()=>{if(!map||!ready)return;for(const [id,on] of [[layers[0],agreements],[layers[1],agreements],[layers[2],false],[layers[3],trails],[layers[4],blm],[layers[5],blm],[layers[6],blm&&blmClosed],[layers[7],blm],[layers[8],easements],[layers[9],easements],[layers[10],false],[layers[11],false],[layers[12],false],[layers[13],false],[layers[14],unknown],[layers[15],false],[layers[16],false],[layers[17],false],[layers[18],false],[layers[19],false],[layers[20],trails],[layers[21],nonmotorized]] as [string,boolean][])if(map.getLayer(id))map.setLayoutProperty(id,'visibility',shown(on));},[map,ready,roads,trails,nonmotorized,unknown,blm,blmClosed,agreements,easements]);
 if(!open)return null;
 return <section className="card" aria-label={`Unit ${unit} roads, trails and access`} style={{margin:'12px 0'}}>
  <details className="map-control-group">
   <summary>Roads, trails and access · Unit {unit}</summary>
   {control}
   <RoadConfidence map={map} ready={ready} source={source} state="ID" onPublicChange={setRoads}/>
   <div style={{display:'flex',flexWrap:'wrap',gap:12}}>
    <label><input type="checkbox" checked={trails} onChange={e=>setTrails(e.target.checked)}/> <span style={{color:"#e16cfa"}}>┄┄</span> Smaller motorized routes · ATV / motorcycle</label>
    <label><input type="checkbox" checked={nonmotorized} onChange={e=>setNonmotorized(e.target.checked)}/> <span style={{color:"#ffdc48"}}>┄┄</span> Non-motorized routes</label>
    <label><input type="checkbox" checked={unknown} onChange={e=>setUnknown(e.target.checked)}/> Mapped trails · allowed use unknown</label>
    <label><input type="checkbox" checked={blm} onChange={e=>setBlm(e.target.checked)}/> Other BLM routes · vehicle type often unknown</label>
    <label><input type="checkbox" checked={easements} onChange={e=>setEasements(e.target.checked)}/> <span style={{color:'#39e180'}}>■</span> BLM, Forest Service and Forest Legacy areas</label>
    <label><input type="checkbox" checked={agreements} onChange={e=>setAgreements(e.target.checked)}/> <span style={{color:'#f6d04d'}}>■</span> IDFG access and timber agreements</label>
   </div>
   {unit==='36'&&(agreements||easements)&&<p className="small muted">The current snapshot contains no Access Yes! agreements or BLM MAPLand access easements within Unit 36. This does not establish that other access rights do not exist. Check current agency information.</p>}
   {unit==='36'&&<p className="small muted">Unit 36 includes designated wilderness, where motorized travel is prohibited. Mapped roads and trails do not establish vehicle permission; check Forest Service maps and current orders.</p>}
   {blm&&<p className="small"><label><input type="checkbox" checked={blmClosed} onChange={e=>setBlmClosed(e.target.checked)}/> Show other BLM records marked closed to OHV use</label> <span className="muted">(off by default)</span></p>}
   <details className="small" style={{margin:'12px 0'}}><summary style={{cursor:'pointer',padding:'8px 0',fontWeight:600}}>Map legend</summary>
   <div aria-label="Road and access map legend" style={{display:'grid',gap:6,marginTop:8}}>
    <div><span style={{color:"#ff5363",fontWeight:800}}>× × ×</span> Forest Service route outside published open dates for the displayed vehicle types on the selected date</div>
    {[...roadClasses.map(({color,label})=>[color,label]),["#e16cfa","Smaller motorized route (dashed)"],["#ffdc48","Observed non-motorized route (dashed)"],["#b7b7b7","Mapped trail · use unknown (dashed)"],["#39e180","Easement or Forest Legacy area (dotted)"],["#f6d04d","IDFG access agreement boundary (dashed)"]].map(([color,label])=><div key={label} style={{display:'flex',alignItems:'center',gap:10}}><span aria-hidden="true" style={{display:'inline-block',width:30,flex:'0 0 30px',height:0,borderTop:`4px ${label.includes('dashed')?'dashed':label.includes('dotted')?'dotted':'solid'} ${color}`}}/><span>{label}</span></div>)}
   </div>
   </details>
   <details className="small" style={{margin:'12px 0'}}><summary style={{cursor:'pointer',padding:'8px 0',fontWeight:600}}>Road access details</summary>
   <p className="small muted">Use Land layers for public and private ownership. Travel colors show the recorded vehicle type or trail use. Check individual routes for seasonal limits.</p>
   <p className="small muted">Check <a href="https://idfg.idaho.gov/access/large-tracts/maps">IDFG timber road rules</a> and posted signs. Forest Legacy areas alone do not grant entry.</p>
   <p className="small muted">Tap a line or area for agency details and a Google Street View link, where imagery is available. These are mapped records, not a guarantee of legal access or a connected public route. Roads can cross private land; seasonal rules, closures and posted signs apply.</p>
   <p className="small muted">Red Xs mark Forest Service routes outside published motorized open dates for the selected day. Missing or unclear dates are not marked; temporary closures and current conditions are not included. Road lines include agency inventories, not a guaranteed drivable or publicly accessible network. Some require high clearance, are seasonally closed, cross private land or have restrictions. Gray unclassified BLM lines may be trails or closed to OHV use; truck access is unknown. BLM observed uses are grouped under the smaller motorized and non-motorized switches; observation does not determine legal use. Pink roads carry an agency private-road designation or a Census private-road code. Gray roads lack enough evidence to verify vehicle access. Tap a line for details. Mapped segments can stop at the unit boundary or where agency coverage ends; gaps are not automatically connected. Different records can overlap; the dashed trail style does not mean it is disconnected.</p>
   </details>
   {unit==='48'&&agreements&&<p className="small muted">Draper Wood River Preserve and Colorado Gulch Preserve are fishing-only according to IDFG; hunting is not allowed. Check each property page for current rules and notification requirements.</p>}
   {unit==='49'&&agreements&&<p className="small muted">IDFG’s Unit 49 summary currently says no Access Yes! properties, but its active agreement map contains areas intersecting the unit. Tap an agreement for IDFG’s approximate driving directions and current rules. Exact gates and connecting routes are not verified.</p>}
   {agreements&&unitDirections[unit]&&<details><summary>Access Yes! driving directions</summary>{unitDirections[unit].map(([id,name])=><p key={id} className="small"><strong>{name}:</strong> {directions[id]} <a href={`https://idfg.idaho.gov/ifwis/huntplanner/yes/property/${id}`} target="_blank" rel="noreferrer">Check IDFG property details</a></p>)}<p className="small muted">Directions are approximate. Confirm current property terms; exact gates and connecting routes are not verified.</p></details>}
   <details className="small" style={{margin:'12px 0'}}><summary style={{cursor:'pointer',padding:'8px 0',fontWeight:600}}>Agency sources and coverage</summary>
   <p className="small muted">Agency snapshots fetched {meta.fetched}. Forest Service routes show published vehicle and seasonal designations; BLM records include restricted and unverified routes. Public roads include the ITD State Highway System and Local Road Inventory, and Blaine County segments with a public road class and an identified public maintainer. Private roads may have public easements. BLM access records can have specific conditions and do not authorize use of surrounding private land. IDFG agreements are areas, not verified road easements; allowed activities vary, and some properties do not allow big-game hunting. Check each property’s current rules. Road and easement coverage is incomplete. <a href="https://www.blm.gov/programs/recreation/recreation-programs/travel-and-transportation/public-lands-access-data" target="_blank" rel="noreferrer">BLM access data</a> · <a href="https://idfg.idaho.gov/yes" target="_blank" rel="noreferrer">Access Yes! rules</a> · <a href="https://itd.idaho.gov/gis-maps/" target="_blank" rel="noreferrer">Idaho road inventories</a> · <a href="https://maps.blainecountyid.gov/" target="_blank" rel="noreferrer">Blaine County road map</a> · <a href="https://www.fs.usda.gov/visit/maps/motor-vehicle-use-maps" target="_blank" rel="noreferrer">Forest Service MVUMs</a></p>
   </details>
  </details>
  {(error||regional.notice)&&<p role="status">{error||regional.notice}</p>}
 </section>;
}
