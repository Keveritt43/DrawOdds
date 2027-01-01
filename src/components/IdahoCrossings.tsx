'use client';
import {useEffect,useState} from 'react';
import type {ErrorEvent,Map as RoadMap,MapMouseEvent} from 'maplibre-gl';
import {gapAccessLinks} from '@/lib/gapAccess';
import {roadHits} from '@/lib/roadHits';

const layer='id-private-crossings';
const color='#ba4200';

export function crossingNotice(map:RoadMap,event:MapMouseEvent){
 if(!map.getLayer(layer)||map.getLayoutProperty(layer,'visibility')==='none')return;
 const rows=roadHits(map,event.point,[layer]);
 if(!rows.length)return;
 const warning=document.createElement('div');
 const heading=document.createElement('strong');
 heading.style.color=color;
 heading.textContent='Private ground · public access unverified';
 const note=document.createElement('div');
 note.textContent='Idaho Parks and Recreation flags this crossing. Confirm permission or a public right of way before continuing, even if an adjoining road is open.';
 warning.append(heading,note);
 const seen=new Set<string>();
 for(const {properties:p} of rows){
  const link=gapAccessLinks('idpr/'+p.guid)[0];
  if(!link||seen.has(p.guid))continue;
  seen.add(p.guid);
  const details=document.createElement('div');
  details.textContent=[p.name,p.county+' County',p.category].filter(Boolean).join(' · ');
  const anchor=document.createElement('a');
  anchor.href=link.url;anchor.target='_blank';anchor.rel='noopener noreferrer';
  anchor.textContent='View Idaho crossing record';
  warning.append(details,anchor,document.createElement('br'));
 }
 warning.append(document.createElement('hr'));
 return warning;
}

export default function IdahoCrossings({map,ready,available}:{map:RoadMap|null;ready:boolean;available:boolean}){
 const [enabled,setEnabled]=useState(true);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  if(!map||!ready)return;
  const onError=(e:ErrorEvent)=>{if((e as {sourceId?:string}).sourceId===layer)setFailed(true);};
  setFailed(false);
  map.on('error',onError);
  map.addSource(layer,{type:'geojson',data:'/road-facilities/id-private-crossings.geojson?v=1'});
  map.addLayer({id:layer,source:layer,type:'line',minzoom:10,layout:{visibility:'none'},
   paint:{'line-width':6,'line-color':color,'line-dasharray':[.8,1]}});
  return ()=>{
   map.off('error',onError);
   if(map.getLayer(layer))map.removeLayer(layer);
   if(map.getSource(layer))map.removeSource(layer);
  };
 },[map,ready]);
 useEffect(()=>{
  if(map&&ready&&map.getLayer(layer))map.setLayoutProperty(layer,'visibility',available&&enabled?'visible':'none');
 },[map,ready,available,enabled]);
 return <div style={{marginTop:8}}>
  <label><input type="checkbox" disabled={!available} checked={available&&enabled} onChange={e=>setEnabled(e.target.checked)}/>
   <span aria-hidden="true" style={{color}}> ━ ━ </span>Unverified private crossings</label>
  {available&&enabled&&<div className="small muted">{failed?'Idaho crossing notices could not load. Check the state map.':
   'Idaho flags these roads and trails on private ground. Tap a dashed orange line for details. Confirm permission before crossing.'}</div>}
 </div>;
}
