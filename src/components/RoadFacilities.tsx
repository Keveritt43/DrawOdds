'use client';

import {useEffect,useState} from 'react';
import {Popup,type Map as RoadMap,type MapMouseEvent} from 'maplibre-gl';
import {checkPopup} from './RoadChecks';
import {roadHits} from '@/lib/roadHits';

const source='road-facilities';
const kinds=['fs','blm','parking'] as const;
const layer=(kind:string)=>source+'-'+kind;
const parkingColor='#6639bb', trailColor='#167437';

export function facilityPopup(map:RoadMap,event:MapMouseEvent){
 if(checkPopup(map,event))return true;
 const layers=kinds.map(layer).filter(id=>map.getLayer(id));
 if(!layers.length)return false;
 const hit=roadHits(map,event.point,layers)[0];
 if(!hit||hit.geometry.type!=='Point')return false;
 const p=hit.properties;
 const content=document.createElement('div');
 const title=document.createElement('strong');
 title.textContent=p.name;
 content.append(title);
 const description=document.createElement('div');
 description.textContent=p.kind==='fs'?'Forest Service trailhead':p.kind==='parking'?'BLM parking area':'BLM trailhead';
 content.append(description);
 if(p.status){
  const warning=document.createElement('strong');
  warning.textContent='Agency status · '+p.status;
  content.append(warning);
 }
 const note=document.createElement('div');
 note.textContent='Check current access and closures. A mapped site does not guarantee a drivable approach.';
 content.append(note);
 if(/^https:\/\/www\.(fs\.usda|blm)\.gov\//.test(p.link)){
  const link=document.createElement('a');
  link.href=p.link;
  link.target='_blank';
  link.rel='noopener noreferrer';
  link.textContent='Agency site details';
  content.append(link);
 }else{
  const ref=document.createElement('small');
  ref.textContent='Agency record '+p.key;
  ref.style.overflowWrap='anywhere';
  content.append(ref);
 }
 const [lon,lat]=hit.geometry.coordinates;
 new Popup({className:'road-popup',maxWidth:'min(280px, 80vw)'}).setLngLat([lon,lat]).setDOMContent(content).addTo(map);
 return true;
}

type Props={map:RoadMap|null,ready:boolean,state:string,forest:boolean,blm:boolean};
export default function RoadFacilities({map,ready,state,forest,blm}:Props){
 const [trail,setTrail]=useState(true);
 const [parking,setParking]=useState(true);
 useEffect(()=>{
  if(!map||!ready)return;
  map.addSource(source,{type:'geojson',data:'/road-facilities/'+state.toLowerCase()+'.geojson'});
  for(const kind of kinds){
   map.addLayer({id:layer(kind),source,type:'circle',minzoom:10,filter:['==',['get','kind'],kind],
    paint:{'circle-radius':8,'circle-stroke-width':2,'circle-stroke-color':'#fff',
     'circle-color':['case',['has','status'],'#ab1927',kind==='parking'?parkingColor:trailColor]}});
  }
  return ()=>{
   for(const kind of kinds)if(map.getLayer(layer(kind)))map.removeLayer(layer(kind));
   if(map.getSource(source))map.removeSource(source);
  };
 },[map,ready,state]);
 useEffect(()=>{
  if(!map||!ready)return;
  for(const kind of kinds){
   const visible=(kind==='fs'?forest:blm)&&(kind==='parking'?parking:trail);
   map.setLayoutProperty(layer(kind),'visibility',visible?'visible':'none');
  }
 },[map,ready,state,forest,blm,trail,parking]);
 return <div style={{marginTop:8}}>
  <div style={{display:'flex',flexWrap:'wrap',gap:12}}>
   {([[trail,setTrail,forest||blm,trailColor,'Trailheads'],[parking,setParking,blm,parkingColor,'BLM parking']] as const).map(
    ([value,set,available,color,label])=><label key={label}>
     <input type="checkbox" checked={available&&value} disabled={!available}
      onChange={e=>set(e.target.checked)}/> <span aria-hidden="true"
      style={{display:'inline-block',background:color,width:12,height:12,borderRadius:'50%',border:'1px solid white'}}/> {label}
    </label>)}
  </div>
  <div className="small muted">Zoom in for sites. Tap for access details.{state==='WA'?' Red circles mark sites listed as unreachable.':''}</div>
 </div>;
}
