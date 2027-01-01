'use client';

import {useEffect,useState} from 'react';
import {Popup,type ExpressionSpecification,type Map as RoadMap,type MapMouseEvent,type ErrorEvent} from 'maplibre-gl';
import {blmColors,blmRuleColors,blmRuleLink,blmRuleNote} from '@/lib/blmRoadRules';
import {crossingNotice} from './IdahoCrossings';
import {roadHits} from '@/lib/roadHits';

const layer='blm-travel-rules';

function paint(date:string):ExpressionSpecification{
 const [first,...rest]=blmRuleColors(date);
 const cases=rest.flatMap((color,i)=>[i+1,color]);
 return ['match',['get','rule'],0,first,...cases,blmColors.check];
}

// Keep underlying road records and restrictions visible when multiple sources overlap.
export function showBlmRules(map:RoadMap,event:MapMouseEvent,base?:HTMLElement){
 const crossing=crossingNotice(map,event);
 const hits=map.getLayer(layer)&&map.getLayoutProperty(layer,'visibility')!=='none'?roadHits(map,event.point,[layer]):[];
 if(!hits.length&&!crossing)return;
 const date=map.getContainer().dataset.roadDate||'';
 const content=base??document.createElement('div');
 const rules=document.createElement('div');
 const seen=new Set<string>();
 const priority={restricted:0,hours:1,check:2,window:3};
 const rows=hits.flatMap(hit=>{
  const p=hit.properties;
  const note=blmRuleNote(p.rule,date);
  if(!note||seen.has(p.guid))return [];
  seen.add(p.guid);
  return [{note,p}];
 }).sort((a,b)=>priority[a.note.status]-priority[b.note.status]);
 if(!rows.length&&!crossing)return;
 if(crossing)rules.append(crossing);
 for(const {note,p} of rows){
  const heading=document.createElement('strong');
  heading.textContent='BLM · '+note.title;
  heading.style.color=blmColors[note.status];
  rules.append(heading);
  const description=document.createElement('div');
  description.textContent=[p.name,p.asset?.toLowerCase(),date,...note.lines].filter(Boolean).join('\n');
  rules.append(description);
  if(note.notice){
   const notice=document.createElement('a');
   notice.href=note.notice;notice.target='_blank';notice.rel='noopener noreferrer';
   notice.textContent='BLM winter closure notice';
   rules.append(notice,document.createElement('br'));
  }
  const url=blmRuleLink(p.layer,p.guid);
  if(url){
   const link=document.createElement('a');
   link.href=url;link.target='_blank';link.rel='noopener noreferrer';
   link.textContent='View BLM route record';
   rules.append(link);
  }
  rules.append(document.createElement('hr'));
 }
 if(base){
  const label=document.createElement('strong');
  label.textContent='Other map evidence at this location';
  rules.append(label,document.createElement('br'));
 }
 content.prepend(rules);
 Object.assign(content.style,{color:'#222',whiteSpace:'pre-line',maxHeight:'43vh',overflow:'auto',overflowWrap:'anywhere'});
 if(!base)new Popup({className:'road-popup',maxWidth:'min(305px,80vw)'}).setLngLat(event.lngLat).setDOMContent(content).addTo(map);
}

export default function BlmRoadRules({map,ready,state,available}:{
 map:RoadMap|null;ready:boolean;state:'ID'|'MT';available:boolean;
}){
 const [enabled,setEnabled]=useState(true);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  if(!map||!ready)return;
  const container=map.getContainer();
  const update=()=>{
   if(map.getLayer(layer))map.setPaintProperty(layer,'line-color',paint(container.dataset.roadDate||''));
  };
  const onError=(e:ErrorEvent)=>{if((e as {sourceId?:string}).sourceId===layer)setFailed(true);};
  setFailed(false);
  map.on('error',onError);
  map.addSource(layer,{type:'geojson',data:'/road-facilities/'+state.toLowerCase()+'-blm-rules.geojson?v=2'});
  map.addLayer({id:layer,type:'line',source:layer,minzoom:10,layout:{visibility:'none'},
   paint:{'line-color':paint(container.dataset.roadDate||''),'line-width':5,'line-dasharray':[1.5,1],'line-color-transition':{duration:0}}});
  container.addEventListener('road-date-change',update);
  return ()=>{
   container.removeEventListener('road-date-change',update);
   map.off('error',onError);
   if(map.getLayer(layer))map.removeLayer(layer);
   if(map.getSource(layer))map.removeSource(layer);
  };
 },[map,ready,state]);
 useEffect(()=>{
  if(map&&ready&&map.getLayer(layer))map.setLayoutProperty(layer,'visibility',available&&enabled?'visible':'none');
 },[map,ready,state,available,enabled]);
 return <div style={{marginTop:8}}>
  <label><input type="checkbox" checked={available&&enabled} disabled={!available} onChange={e=>setEnabled(e.target.checked)}/> BLM travel rules</label>
  {available&&enabled&&(failed?<div role="alert">BLM travel rules could not load. Check the agency map.</div>:
   <div className="small muted">
    <div style={{display:'flex',flexWrap:'wrap',columnGap:12}}>
     <span><span style={{color:blmColors.restricted}}>━ ━</span> Closed or restricted</span>
     <span><span style={{color:blmColors.check}}>━ ━</span> Check hours or limits</span>
     {state==='ID'&&<span><span style={{color:blmColors.window}}>━ ━</span> Within published dates</span>}
    </div>
    Tap a dashed line for the rule on your travel date. Check signs, current orders and permission. {state==='ID'&&'An OHV closure applies to off-highway vehicles. '}These dates don’t change the road distance calculation.
   </div>)}
 </div>;
}
