'use client';
import {useEffect,useRef,useState} from 'react';
import type {Map as RoadMap} from 'maplibre-gl';
import {roadCalendarDay,selectedRoadDate} from '@/lib/roadDate';

export function useRoadDate(map:RoadMap|null,open:boolean,state:string){
 const zone=['WA','OR','NV'].includes(state)?'America/Los_Angeles':state==='ID'?'America/Boise':state==='AZ'?'America/Phoenix':'America/Denver';
 const [choice,setChoice]=useState('');
 const [today,setToday]=useState(()=>roadCalendarDay(new Date(),zone));
 useEffect(()=>{
  if(!open)return;
  const update=()=>setToday(roadCalendarDay(new Date(),zone));
  update();
  const timer=window.setInterval(update,60_000);
  return ()=>window.clearInterval(timer);
 },[open,zone]);
 const date=choice||today;
 useEffect(()=>{
  if(!map||!open)return;
  const el=map.getContainer();
  el.dataset.roadDate=date;
  el.dispatchEvent(new Event('road-date-change'));
  return ()=>{delete el.dataset.roadDate;el.dispatchEvent(new Event('road-date-change'));};
 },[map,open,date]);
 const [clock,setClock]=useState(()=>selectedRoadDate(date,new Date()));
 const current=useRef(clock);
 useEffect(()=>{
  const next=selectedRoadDate(date,new Date());
  if(next.getTime()===current.current.getTime())return;
  current.current=next;
  setClock(next);
  // A status already displayed was computed for the previous day.
  map?.getContainer().querySelectorAll<HTMLButtonElement>('.road-popup .maplibregl-popup-close-button').forEach(b=>b.click());
 },[map,date]);
 const control=<div style={{margin:'6px 0 12px'}}>
  <div style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:8}}>
   <label style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:8}}>
    Travel date
    <input type="date" aria-label="Travel date" value={date} style={{minHeight:44,maxWidth:'100%',width:154}}
      onChange={e=>setChoice(e.currentTarget.value)}/>
   </label>
   <button type="button" disabled={!choice} style={{minHeight:44,padding:'0 12px'}} onClick={()=>setChoice('')}>Today</button>
  </div>
  <div className="small muted">Shows published seasonal dates. Check signs and temporary closures before driving.</div>
 </div>;
 return {clock,current,control};
}
