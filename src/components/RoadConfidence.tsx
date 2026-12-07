'use client';
import {useEffect,useState} from 'react';
import type {Map as MapLibreMap, FilterSpecification} from 'maplibre-gl';

type State = 'ID'|'WA'|'MT';
const colors=['#00d1e9','#e6c451','#f49b38','#ee6375'];
const names=['Agency-designated public vehicle routes','Other mapped roads · access unverified','Possibly private or restricted','Mapped private road or driveway'];
export const roadConfidenceIds=(state:State)=>colors.map((_,i)=>`road-confidence-${state}-${i}`);
const kind=(...values:string[])=>['in',['get','kind'],['literal',values]];
const eq=(key:string,value:string)=>['==',['coalesce',['get',key],''],value];
const isPrivate=['any',eq('OWNEDBY','PRIVATE'),eq('Ownership','Private'),eq('kind','county_private')];
const fsFull=['all',kind('fs_road','fs_trail'),['any',eq('passengervehicle','open'),eq('highclearancevehicle','open')]];
const idPublic=['any',fsFull,['all',kind('county_road'),eq('local_roadclass','Private Road with Public Access')]];
const idPossible=['all',kind('county_road'),['!',idPublic],['any',['==',['get','maintby'],9],eq('local_roadclass','Agricultural Access')]];
const waPublic=['any',kind('wsdot'),fsFull];
export const waClosedRoad: FilterSpecification = ['all',
 ['==',['get','kind'],'dnr'],
 ['==',['get','ROAD_STATUS_LBL'],'Closed'],
 ['!=',['get','ROAD_PUBLIC_ACCESS_LBL'],'Year-Round'],
];
const waPossible=['all',kind('dnr'),['in',['coalesce',['get','ROAD_PUBLIC_ACCESS_LBL'],''],['literal',['Management Only','Temporarily Gated','Not Driveable']]]];
const mtPossible=['all',kind('mt_road','dnrc_road'),['any',eq('route_group','restricted'),eq('Status','RESIDENTIAL ACCESS')]];
export const filterSet=(state:State):FilterSpecification[]=>{
 const publicFilter=state==='ID'?idPublic:state==='WA'?waPublic:['==',['get','kind'],'__no_validated_public_roads__'];
 const possible=state==='ID'?idPossible:state==='WA'?waPossible:mtPossible;
 const eligible=state==='ID'?kind('county_road','county_private','itd_road','usgs_road','usgs_interstate','usgs_us_highway','usgs_state_highway','blm_public_road','blm_limited_road'):state==='WA'?kind('county','county_private','wsdot','dnr','fs_road','usgs_road','usgs_interstate','usgs_us_highway','usgs_state_highway'):kind('mt_road','dnrc_road','blm_road');
 return [publicFilter,['all',eligible,['!',publicFilter],['!',possible],['!',isPrivate],...(state==='WA'?[['!',waClosedRoad]]:[])],['all',possible,['!',isPrivate],...(state==='WA'?[['!',waClosedRoad]]:[])],['all',eligible,isPrivate]] as FilterSpecification[];
};
export function removeRoadConfidence(map:MapLibreMap,state:State){for(const id of roadConfidenceIds(state))if(map.getLayer(id))map.removeLayer(id);}

/** Road classes describe source evidence, not a determination of a public right of way. */
export function RoadConfidence({map,ready,source,state,onPublicChange,onPublicLayerChange,onAnyChange,showInventory=true,officialGreenDot=false}:{map:MapLibreMap|null;ready:boolean;source:string;state:State;onPublicChange?:(on:boolean)=>void;onPublicLayerChange?:(on:boolean)=>void;onAnyChange?:(on:boolean)=>void;showInventory?:boolean;officialGreenDot?:boolean}) {
 const [enabled,setEnabled]=useState<boolean[]>([true,false,false,false]);
 const unverifiedRoadColor=officialGreenDot?'#727784':colors[1];
 const [sources,setSources]=useState([true,true,true,true]);
 useEffect(()=>{if(!map||!ready||!map.getSource(source))return;const ids=roadConfidenceIds(state),filters=filterSet(state);
  // Public designations draw last so overlapping inventories cannot stripe a blue road.
  for(const i of [3,2,1,0]){const id=ids[i];if(!map.getLayer(id))map.addLayer({id,type:'line',source,filter:filters[i],paint:{'line-color':colors[i],'line-width':i===0?5:3.5},layout:{visibility:'none'}},'units-line');}
  for(const id of ['idaho-closed-roads','idaho-closed-trails','mt620-closed-x'])if(map.getLayer(id))map.moveLayer(id,'units-line');
  return()=>removeRoadConfidence(map,state);
 },[map,ready,source,state]);
 useEffect(()=>{
  if(!map||!ready)return;
  const id=roadConfidenceIds(state)[1];
  if(!map.getLayer(id))return;
  map.setPaintProperty(id,'line-color',unverifiedRoadColor);
  map.setPaintProperty(id,'line-width',officialGreenDot?1.5:3.5);
 },[map,ready,state,officialGreenDot,unverifiedRoadColor]);
 useEffect(()=>{if(map&&ready){const kinds=[...(sources[0]?['fs_road','fs_trail']:[]),...(sources[1]?['blm_public_road','blm_limited_road','blm_road']:[]),...(sources[2]?['county_road','county_private','itd_road','usgs_road','usgs_interstate','usgs_us_highway','usgs_state_highway','county','wsdot','dnr','mt_road','dnrc_road']:[])];const filters=filterSet(state);roadConfidenceIds(state).forEach((id,i)=>{if(map.getLayer(id)){map.setFilter(id,['all',filters[i],['in',['get','kind'],['literal',kinds]]] as FilterSpecification);map.setLayoutProperty(id,'visibility',enabled[i]&&showInventory?'visible':'none');}});}onPublicChange?.(enabled[0]&&sources[0]);onPublicLayerChange?.(enabled[0]&&(state!=='WA'||sources[3]));onAnyChange?.(showInventory&&enabled.some(Boolean));},[map,ready,state,enabled,sources,onPublicChange,onPublicLayerChange,onAnyChange,showInventory]);
 return <div aria-label="Road access evidence layers"><div style={{display:'flex',flexWrap:'wrap',gap:12}}>{names.map((item,i)=>{const name=officialGreenDot&&i===1?'Mapped road context · check official designations':state==='WA'&&i===2?'Restricted or possibly inaccessible':item;return <label key={name}><input type="checkbox" disabled={!showInventory&&i!==0} checked={enabled[i]&&(showInventory||i===0)} onChange={e=>{const checked=e.currentTarget.checked;setEnabled(old=>old.map((v,j)=>i===j?checked:v));}}/> <span style={{color:i===1?unverifiedRoadColor:colors[i]}}>━━</span> {name}</label>;})}</div><details className="small" style={{marginTop:8}}><summary style={{cursor:'pointer',fontWeight:600}}>Filter road sources</summary><div style={{display:'flex',flexWrap:'wrap',gap:12,marginTop:8}}>{['Forest Service','BLM','State, county, city and other roads',...(state==='WA'?['Green Dot map roads (2026)']:[])].map((name,i)=><label key={name}><input type="checkbox" checked={sources[i]} onChange={e=>{const checked=e.currentTarget.checked;setSources(old=>old.map((v,j)=>i===j?checked:v));}}/> {name}</label>)}</div><p className="muted">Filters apply to the four road colors above; separate agency maps, trails, easements and access-program layers have their own controls.</p></details><p className="small muted" style={{margin:'2px 0'}}>Colors describe agency records, not a guarantee of access today. Private ownership can have public easements; roads from different sources can overlap or disagree. Tap a line for its source and check current rules.</p></div>;
}
