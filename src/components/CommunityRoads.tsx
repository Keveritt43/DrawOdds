'use client';

import {useEffect,useState} from 'react';
import type {Map as RoadMap} from 'maplibre-gl';
import {useStateRoadTiles} from './useStateRoadTiles';

const source='community-roads';
const reports=[
 {id:'community-limits',kind:'osm_limit',label:'Reported road restrictions',color:'#b41651'},
 {id:'community-matches',kind:'osm_match',label:'Roads mapped across gaps',color:'#9137ce'},
 {id:'community-barriers',kind:'osm_barrier',label:'Reported gates and barriers',color:'#8b4712'},
];
export const communityLayers=reports.map(r=>r.id);
const copyright='https://www.openstreetmap.org/copyright';

export default function CommunityRoads({map,ready,state}:{map:RoadMap|null;ready:boolean;state:'ID'|'MT'}){
 const [enabled,setEnabled]=useState<string[]>([]);
 const [limited,setLimited]=useState(false);
 const active=enabled.length>0;
 useEffect(()=>{
  if(!map||!ready||!active)return;
  map.addSource(source,{type:'geojson',data:{type:'FeatureCollection',features:[]},
   attribution:'<a href="'+copyright+'">© OpenStreetMap contributors</a>'});
  for(const {id,kind,color} of reports){
   if(kind==='osm_barrier'){
    map.addLayer({id,source,type:'circle',minzoom:11,layout:{visibility:'none'},
     filter:['==',['get','kind'],kind],
     paint:{'circle-color':['case',['any',['has','limit'],['==',['get','locked'],'yes']],'#b41651',color],
      'circle-radius':7,'circle-stroke-color':'white','circle-stroke-width':2}});
   }else{
    map.addLayer({id,source,type:'line',minzoom:11,layout:{visibility:'none'},
     filter:['==',['get','kind'],kind],
     paint:{'line-width':6,'line-dasharray':[1.5,1],'line-color':color}});
   }
  }
  return ()=>{
   for(const id of communityLayers)if(map.getLayer(id))map.removeLayer(id);
   if(map.getSource(source))map.removeSource(source);
  };
 },[map,ready,active]);
 const {notice}=useStateRoadTiles(map,state,source,ready&&active,undefined,true);
 useEffect(()=>{
  if(!map||!ready||!active)return;
  for(const id of communityLayers){
   map.setLayoutProperty(id,'visibility',enabled.includes(id)?'visible':'none');
  }
  map.setFilter('community-barriers',limited?
   ['all',['==',['get','kind'],'osm_barrier'],['any',['has','limit'],['==',['get','locked'],'yes']]]:
   ['==',['get','kind'],'osm_barrier']);
 },[map,ready,enabled,active,limited]);

 return <div style={{marginTop:8}}>
  <strong className="small">Community reports · OpenStreetMap</strong>
  <div style={{display:'flex',flexWrap:'wrap',gap:10}}>
   {reports.map(({id,kind,label,color})=><label key={id}>
    <input type="checkbox" checked={enabled.includes(id)}
     onChange={()=>setEnabled(old=>old.includes(id)?old.filter(v=>v!==id):[...old,id])}/>
    <span aria-hidden="true" style={{color}}> {kind==='osm_barrier'?'●':'╍╍'} </span>{label}
   </label>)}
  </div>
  {enabled.includes('community-barriers')&&<label className="small">
   <input type="checkbox" checked={limited} onChange={e=>setLimited(e.target.checked)}/>
   Only barriers with a reported lock or access limit (red)
  </label>}
  {active&&<div className="small">
   {notice&&<div role="status">{notice}</div>}
   Tap a dashed line or dot. Reports can be incomplete or outdated. Check signs and agency rules before driving.
   {enabled.includes('community-matches')&&' Purple dashes show roads missing from the agency gap review. Permission is unconfirmed.'}
   <div><a href={copyright} target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a> · Dec 31, 2026 · <a href={'/community-roads/'+state.toLowerCase()+'/index.json'} target="_blank" rel="noopener noreferrer">ODbL data</a></div>
  </div>}
 </div>;
}
