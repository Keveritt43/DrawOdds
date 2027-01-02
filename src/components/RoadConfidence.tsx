'use client';

import {mtRoadKinds,mtRoadLinks} from '@/lib/mtRoadReview';
import {roadWidth,verifiedOpacity} from '@/lib/roadStyles';
import {kittitasQuery,mvumRoadQuery,highwayQuery} from '@/lib/roadReview';
import IdahoCrossings from './IdahoCrossings';
import BlmRoadRules from './BlmRoadRules';
import RoadChecks from './RoadChecks';
import RoadFacilities from './RoadFacilities';
import {removeSeasonalLayer} from './useSeasonalLayer';
import {addAdminRoads,showAdminRoads,removeAdminRoads} from './forestAdminRoads';
import {accessOverlaps,itdQuery,owyheeInventory,owyheeNotice} from '@/lib/roadAccessNotes';
import {useEffect, useState} from 'react';
import type {Map as MapLibreMap, FilterSpecification, ExpressionSpecification} from 'maplibre-gl';
import type {StateCode} from '@/lib/states';

type State = StateCode;
/** Order matters: road tiles store the index as accessClass. Append, don't reorder. */
export const roadClasses = [
 {color: '#00d1e9', label: 'Verified public vehicle access'},
 {color: '#b5b9c5', label: 'Vehicle access unknown'},
 {color: '#ee6375', label: 'Listed private road'},
 {color: '#7f9cff', label: 'County road · likely public'},
];

const stateRoads = ['hpms_state','itd_highway','wsdot_state_1','wsdot_state_2','wsdot_state_3','wsdot_state_4','mdt_0','mdt_1','mdt_2','usgs_highway'];
const countyEvidence = ['mt_county_hpms','achd_pave','itd_extra','hpms_local','bonner','lincoln_old','lincoln','beaverhead','king','yakima','missoula','flathead','itd_hpms','mt_travel','kittitas_log','bannock_public','bannock_private','ada_private','ada_local','skamania','mt_local'];
const forestEvidence = ['wa_dnr_public'];
const countyPrivate = ['boundary_private','stevens','pend_oreille','columbia_wa','polk_or','jackson_or','gilpin','elbert','yavapai'];
const localRoads = [...countyPrivate,...countyEvidence,'itd_road','county_road','county_private','county','wsdot','wa_county_public','mt_private','usgs_county'];
const otherRoads = ['mt_bor_hpms','mt_refuge','mt_blm_hpms','msdi_private','dnrc_private',...forestEvidence,'usgs_road','usgs_private','usgs_interstate','usgs_us_highway','usgs_state_highway','dnr','mt_road','dnrc_road'];

const roadSources = [
 {label: 'Forest Service', kinds: ['fs_road','fs_trail','fs_basic']},
 {label: 'BLM', kinds: ['blm_public_road','blm_limited_road','blm_road','id_blm_full','id_silver_valley','mt_blm_hpms']},
 {label: 'State highways', kinds: stateRoads},
 {label: 'County and city roads', kinds: localRoads},
 {label: 'Other road inventories', kinds: [...otherRoads.filter(k=>k!=='mt_blm_hpms'&&k!=='mt_refuge'),'id_timber_road']},
];
const refugeSource={label:'Fish and Wildlife Service',kinds:['mt_refuge']};
const supplement = ['in',['get','kind'],['literal',[...mtRoadKinds,...countyEvidence,...forestEvidence,'fs_basic']]];
const privateRoad = ['all',['!=',['get','ownershipConflict'],true],['any',
 ['all',supplement,['==',['get','accessClass'],2]],
 ['in',['get','kind'],['literal',[...countyPrivate,'msdi_private','dnrc_private','county_private','mt_private','usgs_private']]],
 ['==',['downcase',['to-string',['get','OWNEDBY']]],'private'],
 ['==',['downcase',['to-string',['get','local_roadclass']]],'private road'],
 ['==',['downcase',['to-string',['get','local_roadclass']]],'private driveway'],
 ['==',['downcase',['to-string',['get','RoadClass']]],'private'],
]];
const kind = (...values: string[]) => ['in',['get','kind'],['literal',values]];
const eq = (key: string, value: string) => ['==',['coalesce',['get',key],''],value];
// Numbered county roads in the national road file. Likely public, but no agency
// inventory confirms them, so they stay out of the verified class.
const countyRoad = kind('usgs_county');
const fsFull = ['all',kind('fs_road','fs_trail'),
 ['any',eq('passengervehicle','open'),eq('highclearancevehicle','open')]];
const motorized = ['all',kind('blm_public_road','blm_road','id_blm_full'),
 ['==',['downcase',['to-string',['get','PLAN_OHV_ROUTE_DSGNTN']]],'open'],
 ['==',['downcase',['to-string',['get','PLAN_ACCESS_RSTRCT']]],'none'],
 ['==',['downcase',['to-string',['get','PLAN_SEASON_RSTRCT_CODE']]],'no'],
];
const smallMode = ['in',['get','PLAN_ALLOW_MODE_TRNSPRT'],['literal',[
 'MTC_ATV_UTV_SHARED','MTC_ATV_SHARED','MTC_ONLY','MTC_SHARED','MTC_ATV_ONLY','MTC_ATV_UTV_ONLY',
]]];
export const blmSmall = ['all',motorized,smallMode] as unknown as ExpressionSpecification;
export const conflictNote = 'This ownership or Census record overlaps a public vehicle route. Check the agency record and signs before driving.';
const idLocal = ['any',
 ['all',kind('itd_road'),['==',['get','IsLRI'],1],['>',['number',['get','LRI_Jurisdiction_Primary'],0],0]],
 ['all',kind('county_road'),['any',
  eq('local_roadclass','Private Road with Public Access'),
  ['all',['in',['get','maintby'],['literal',[1,2,3,4,5,6,7,8]]],
   ['in',['get','local_roadclass'],['literal',[
    'City','Rural Minor Access','Rural Major Collector','Rural Minor Collector','Other Principal Arterial',
    'Minor Arterial','Improved Access','Recreational Access','Agricultural Access','Rural Major Access',
   ]]]],
 ]],
];
export const waClosedRoad: ExpressionSpecification = ['all',
 ['in',['get','kind'],['literal',['dnr','dnr_closure']]],
 ['==',['get','ROAD_STATUS_LBL'],'Closed'],
 ['!=',['get','ROAD_PUBLIC_ACCESS_LBL'],'Year-Round'],
];
export const roadConfidenceIds = (state: State) => roadClasses.map((_, i) => `road-confidence-${state}-${i}`);

export const filterSet = (state: State): FilterSpecification[] => {
 const blmFull = ['all',motorized,['in',['get','PLAN_ALLOW_MODE_TRNSPRT'],
  ['literal',['ALL_MOTO_VEH','STRT_LGL_VEH','TECH_VEH_SHARED']]]];
 const publicFilter = ['any',['all',kind('id_timber_road'),eq('ACCESSSTAT','Open'),['==',['get','accessClass'],0]],['all',supplement,['==',['get','accessClass'],0]],kind(...stateRoads,'wsdot','wa_county_public'),fsFull,blmFull,
  ...(state === 'ID' ? [idLocal,['all',kind('id_silver_valley'),['==',['get','accessClass'],0]]] : [])];
 const roadRecord = kind(...stateRoads,...localRoads,...otherRoads,'fs_basic','fs_road','id_blm_full','id_silver_valley','blm_public_road','blm_limited_road','blm_road');
 return [
  publicFilter,
  ['all',roadRecord,['!',blmSmall],['!',publicFilter],['!',privateRoad],['!',countyRoad],...(state === 'WA' ? [['!',waClosedRoad]] : [])],
  ['all',roadRecord,privateRoad,['!',publicFilter]],
  countyRoad,
 ] as FilterSpecification[];
};

export function appendRoadSource(content: HTMLElement, source: string | undefined, sourceId: unknown, road?:Record<string,unknown>, point?:{lng:number,lat:number}) {
 if(road)for(const {title,url} of mtRoadLinks(road)){
  const a=document.createElement('a');
  a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=title;
  content.append(document.createElement('br'),a);
 }
 if (!source) return;
 const link = document.createElement('a');
 if(road?.kind==='itd_road'){
  if(owyheeInventory(road)){
   const warning=document.createElement('a');
   warning.href=owyheeNotice;warning.target='_blank';warning.rel='noopener noreferrer';
   warning.textContent='Owyhee County winter closures · Nov 2026 notice (PDF). Check affected sections before driving.';
   content.append(document.createElement('br'),warning);
  }
  const query=itdQuery(road.RouteID,road.LRI_Jurisdiction_Primary);
  link.href=query?source+'/query?'+query:source;
  link.textContent=query?'ITD inventory · route '+road.RouteID:'ITD road inventory';
  link.target='_blank';link.rel='noopener noreferrer';
  content.append(document.createElement('br'),link);
  return;
 }
 if(road?.kind==='county_private'&&source.includes('gis.co.kittitas.wa.us/')){
  const lookup=kittitasQuery(road);
  link.href=lookup?source+'/query?'+lookup:source;
  link.textContent=lookup?'Kittitas County · records for '+road.FULLNAME:'Kittitas County road inventory';
  link.target='_blank';link.rel='noopener noreferrer';
  content.append(document.createElement('br'),link);
  return;
 }
 if(road?.kind==='itd_highway'){
  const lookup=highwayQuery(road);
  link.href=lookup?source+'/query?'+lookup:source;
  link.textContent=lookup?'ITD highway segments · '+road.RouteId:'ITD highway inventory';
  link.target='_blank';link.rel='noopener noreferrer';
  content.append(document.createElement('br'),link);
  return;
 }
 if(road?.kind==='fs_road'){
  const lookup=point && mvumRoadQuery(road,point);
  link.href=lookup?source+'/query?'+lookup:source;
  link.textContent=lookup?'Forest Service · nearby segments of route '+road.id:'Forest Service road inventory';
  link.target='_blank';link.rel='noopener noreferrer';
  content.append(document.createElement('br'),link);
  return;
 }
 if(road?.kind==='dnrc_private'&&typeof sourceId==='string'&&/^\{[\da-f-]{36}\}$/i.test(sourceId)){
  const query=new URLSearchParams({where:"GlobalID='"+sourceId+"'",outFields:'GlobalID,CommonName,RoadName2,Status,System,Jurisdict,Source,OpenForUseTo',returnGeometry:'false',f:'pjson'});
  link.href=source+'/query?'+query;
  link.textContent='Montana DNRC · private road record';
  link.target='_blank';link.rel='noopener noreferrer';
  content.append(document.createElement('br'),link);
  return;
 }
 const recordId = typeof sourceId === 'string' && /^\d+$/.test(sourceId) ? sourceId : null;
 const query = new URLSearchParams({objectIds: recordId ?? '', outFields: '*', returnGeometry: 'false', f: 'pjson'});
 link.href = recordId ? `${source}/query?${query}` : source;
 link.target = '_blank';
 link.rel = 'noopener noreferrer';
 link.textContent=road&&mtRoadKinds.includes(String(road.kind))?(road.kind==='mt_refuge'?'FWS road record':'Federal highway record')+' · '+sourceId:road?.kind==='msdi_private' ? 'Montana State Library · transportation data' : typeof sourceId === 'string' ? `View agency source · record ${sourceId}` : 'View agency source';
 content.append(document.createElement('br'), link);
}

export function appendAccessContext(content:HTMLElement, primary:Record<string,unknown>,
 hits:{properties:Record<string,unknown>}[], sources:Record<string,string|undefined>){
 const records=hits.map(hit=>hit.properties);
 if(primary.accessClass===0&&records.some(p=>p.accessClass===2)){
  const alert=document.createElement('strong');
  alert.textContent='A private road is also mapped here. Roads may cross or overlap. Check which route you are on before driving.';
  content.append(document.createElement('br'),alert);
 }
 const rows=accessOverlaps(primary,records);
 if(!rows.length)return;
 const details=document.createElement('details');
 const summary=document.createElement('summary');
 summary.textContent='Other access records here ('+rows.length+')';
 details.append(summary);
 for(const {title,note,reference,record} of rows){
  const entry=document.createElement('div');
  const heading=document.createElement('strong');
  heading.textContent=title;
  entry.append(heading,document.createElement('br'),document.createTextNode(note));
  if(reference)entry.append(document.createElement('br'),document.createTextNode('Recording '+reference));
  appendRoadSource(entry,sources[String(record.kind)],record.source_id,record);
  details.append(entry);
 }
 content.append(details);
}

export function removeRoadConfidence(map: MapLibreMap, state: State) {
 removeSeasonalLayer(map);
 if(state==='ID'||state==='MT')removeAdminRoads(map);
 for (const id of roadConfidenceIds(state)) if (map.getLayer(id)) map.removeLayer(id);
}

export function RoadConfidence({map,ready,source,state,beforeLayer='units-line',onPublicChange,onPublicLayerChange,onAnyChange,showInventory=true,officialGreenDot=false}:{
 map: MapLibreMap|null; ready: boolean; source: string; state: State; beforeLayer?:string;
 onPublicChange?: (on: boolean) => void; onPublicLayerChange?: (on: boolean) => void;
 onAnyChange?: (on: boolean) => void; showInventory?: boolean; officialGreenDot?: boolean;
}) {
 const sourceOptions=state==='MT'?[...roadSources,refugeSource]:roadSources;
 const [enabled, setEnabled] = useState(() => roadClasses.map(() => true));
 const [sources, setSources] = useState(() => [...roadSources,refugeSource].map(() => true));
 const hasAdmin=state==='MT'||state==='ID';
 const [admin,setAdmin]=useState(true);
 const [greenDot, setGreenDot] = useState(true);
 useEffect(() => {
  if (!map || !ready || !map.getSource(source)) return;
  const ids = roadConfidenceIds(state);
  const filters = filterSet(state);
  // Property-specific routes and closures must remain visible above the road inventories.
  for (const i of [1,3,2,0]) {
   const id = ids[i];
   if (!map.getLayer(id)) map.addLayer({id,type:'line',source,filter:filters[i],
    paint:{'line-color':roadClasses[i].color,'line-width':roadWidth(i),'line-opacity':i===0?verifiedOpacity:1},
    layout:{visibility:'none'}},beforeLayer);
  }
  for (const id of ['idaho-closed-roads','idaho-closed-trails','mt620-closed-x','wa-dnr-closed-road'])
   if (map.getLayer(id)) map.moveLayer(id,'units-line');
  if(hasAdmin)addAdminRoads(map,source,ids[0]);
  return () => removeRoadConfidence(map,state);
 },[map,ready,source,state,hasAdmin,beforeLayer]);

 useEffect(() => {
  if (map && ready) {
   const kinds = sourceOptions.flatMap(({kinds}, i) => sources[i] ? kinds : []);
   const filters = filterSet(state);
   roadConfidenceIds(state).forEach((id, i) => {
    if (!map.getLayer(id)) return;
    map.setFilter(id,['all',filters[i],['in',['get','kind'],['literal',kinds]]] as FilterSpecification);
    map.setLayoutProperty(id,'visibility',enabled[i] && showInventory ? 'visible' : 'none');
   });
   if(hasAdmin)showAdminRoads(map,admin && sources[0] && showInventory);
   const unknownLayer = roadConfidenceIds(state)[1];
   if (map.getLayer(unknownLayer)) map.setPaintProperty(unknownLayer,'line-width',roadWidth(1,officialGreenDot));
  }
  onPublicChange?.(showInventory && enabled[0] && sources[0]);
  onPublicLayerChange?.(enabled[0] && greenDot);
  onAnyChange?.(showInventory && enabled.some(Boolean));
 },[map,ready,state,enabled,sources,admin,hasAdmin,greenDot,onPublicChange,onPublicLayerChange,onAnyChange,showInventory,officialGreenDot]);

 return <div aria-label="Road access evidence layers">
  <div style={{display:'flex',flexWrap:'wrap',gap:12}}>
   {[0,3,2,1].map(i=>({...roadClasses[i],i})).map(({color,label,i})=><label key={label}>
    <input type="checkbox" disabled={!showInventory&&i!==0} checked={enabled[i]&&(showInventory||i===0)}
      onChange={e=>{const checked=e.currentTarget.checked;setEnabled(old=>old.map((value,j)=>i===j?checked:value));}}/> <span aria-hidden="true" style={{color}}>━━</span> {label}
   </label>)}
  </div>
  {['ID','MT','WA'].includes(state)&&<RoadFacilities map={map} ready={ready} state={state}
    forest={showInventory&&sources[0]} blm={showInventory&&sources[1]}/>}
  {(state==='ID'||state==='MT')&&<BlmRoadRules map={map} ready={ready} state={state} available={showInventory&&sources[1]}/>}
  {state==='ID'&&<IdahoCrossings map={map} ready={ready} available={showInventory}/>}
  <RoadChecks map={map} ready={ready} state={state}/>
  {hasAdmin&&<label><input type="checkbox" checked={admin&&sources[0]} disabled={!sources[0]}
    onChange={e=>setAdmin(e.target.checked)}/> <span style={{color:'#e12941'}} aria-hidden="true">✕</span> Forest Service roads · administrative vehicles only</label>}
  <details className="small" style={{marginTop:8}}>
   <summary style={{cursor:'pointer',fontWeight:600}}>Filter road sources</summary>
   <div style={{display:'flex',flexWrap:'wrap',gap:12,marginTop:8}}>
    {sourceOptions.map(({label},i)=><label key={label}>
     <input type="checkbox" checked={sources[i]} onChange={e=>{const checked=e.currentTarget.checked;setSources(old=>old.map((value,j)=>i===j?checked:value));}}/> {label}
    </label>)}
    {state==='WA'&&<label><input type="checkbox" checked={greenDot} onChange={e=>setGreenDot(e.currentTarget.checked)}/> Green Dot map roads (2026)</label>}
   </div>
  </details>
  <p className="small muted" style={{margin:'2px 0'}}>Tap a road for its source. Red X marks a mapped vehicle closure.</p>
 </div>;
}
