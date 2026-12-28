'use client';
import {useEffect,useState} from 'react';
import {type ScoutItem,parseScouts,scoutKey} from '@/lib/scouting';
import {type PlanEntry,planKey,cents,budget,applicationFile,readPlan} from '@/lib/applicationCalendar';

type Favorite={state:string;name:string;href:string};
type Props={owner:string|null;states:string[];hunts:Favorite[];units:Favorite[]};
function money(value:number|null){
 return value===null?'Unknown':(value/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
}
function exportCalendar(rows:PlanEntry[]){
 const url=URL.createObjectURL(new Blob([applicationFile(rows)],{type:'text/calendar;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download='drawodds-applications.ics';link.click();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export function ScoutingPlanner({owner,states,hunts,units}:Props){
 const key=planKey(owner);
 const [places,setPlaces]=useState<ScoutItem[]>([]);
 const [rows,setRows]=useState<PlanEntry[]>([]);
 const [filter,setFilter]=useState('');
 const [edit,setEdit]=useState<PlanEntry|null>(null);
 const [remove,setRemove]=useState('');
 const [error,setError]=useState('');
 const [ready,setReady]=useState(false);
 useEffect(()=>{
  const load=(event?:StorageEvent)=>{
   if(event&&event.key===key){setEdit(null);setRemove('');setError('Calendar changed in another tab. Check the latest entries.');}
   try{
    setRows(readPlan(localStorage.getItem(key)));setReady(true);
   }catch{setReady(false);setError('Could not read your application calendar. Existing data was left alone.');}
   try{setPlaces(parseScouts(localStorage.getItem(scoutKey)));}catch{setError('Could not read scouting pins in this browser.');}
  };
  load();
  window.addEventListener('storage',load);
  return ()=>window.removeEventListener('storage',load);
 },[key]);
 function save(next:PlanEntry[]){
  try{
   if(JSON.stringify(readPlan(localStorage.getItem(key)))!==JSON.stringify(rows))throw Error();
   const validated=readPlan(JSON.stringify(next));
   localStorage.setItem(key,JSON.stringify(validated));setRows(validated);
   setEdit(null);setRemove('');setError('');
  }catch{setError('Could not save. Check your entries and storage, then reload if another tab changed your plan.');}
 }
 function editing(entry:PlanEntry){
  setEdit(entry);setError('');setRemove('');
  requestAnimationFrame(()=>document.getElementById('application-entry')?.scrollIntoView({block:'center'}));
 }
 function add(state:string,name=''){
  editing({state,name:name.slice(0,150),id:crypto.randomUUID(),date:'',extra:null,upfront:null,submitted:false});
 }
 const matches=(p:{state:string})=>!filter||p.state===filter;
 const visible=rows.filter(matches);
 const due=visible.filter(p=>!p.submitted);
 const groups=[...new Set(visible.map(p=>p.date.slice(0,4)))];
 return <section id="scouting" className="card" style={{scrollMarginTop:130,overflowWrap:'anywhere'}}>
  <h2>Scouting and applications</h2>
  <p className="small muted">Calendar entries and costs stay on this browser. Map pins and areas are shared by everyone using this browser. Clearing site data removes them.</p>
  <label>Show state <select aria-label="Show scouting state" value={filter} onChange={e=>setFilter(e.target.value)}>
   <option value="">All states</option>{states.map(s=><option key={s}>{s}</option>)}
  </select></label>
  <details style={{marginBlock:14}}>
   <summary>Saved places and hunts ({[...units,...hunts,...places].filter(matches).length})</summary>
   <p className="small">Open a unit to check public land and roads. Open the flag on a state map to show or edit a saved area or waypoint.</p>
   {states.filter(s=>!filter||s===filter).map(s=>{
    const here=(p:{state:string})=>p.state===s;
    if(![...units,...hunts,...places].some(here))return null;
    return <article key={s}>
     <h3>{s} · <a href={'/api/state?code='+s+'&next=%2Fmap'}>Unit map</a></h3>
     {units.filter(here).map(u=><p key={u.href}><a href={u.href+'?explore=1&accessCheck=1&fire=0#terrain-overlap'}>Unit {u.name} · Check road connections</a></p>)}
     {places.filter(here).map(p=><details key={p.id} style={{marginBlock:10}}>
      <summary>{p.kind==='pin'?'Waypoint':'Area'} · {p.name}</summary>
      <p>{p.lat.toFixed(6)}, {p.lng.toFixed(6)}{p.feet!==null?' · '+p.feet+' ft':''}</p>
      {p.note&&<p style={{whiteSpace:'pre-wrap'}}>{p.note}</p>}
     </details>)}
     {hunts.filter(here).map((h,i)=><p key={i}><a href={h.href}>{h.name}</a>{' '}
      <button className="btn small" disabled={!ready} onClick={()=>add(h.state,h.name)}>Plan application</button></p>)}
    </article>;
   })}
  </details>
  <h3>Application calendar and budget</h3>
  <p className="small">Enter your target dates and estimates. Check agency deadlines, fees and time zones before applying. Count shared licenses once. Leave unknown costs blank.</p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <button type="button" className="btn" disabled={!ready} onClick={()=>add(filter||states[0])}>Add application</button>
   {due.length>0&&<button type="button" className="btn" onClick={()=>exportCalendar(visible)}>Download calendar ({due.length} pending)</button>}
  </div>
  {due.length>0&&<p className="small muted">All-day dates with a three-day reminder. Download again after edits.</p>}
  {error&&<p role="alert">{error}</p>}
  {edit&&<form id="application-entry" key={edit.id} className="card" onSubmit={event=>{
   event.preventDefault();
   const data=new FormData(event.currentTarget);
   try{
    const row={...edit,state:String(data.get('state')),name:String(data.get('title')).trim(),date:String(data.get('target')),
     upfront:cents(String(data.get('upfront'))),extra:cents(String(data.get('extra')))};
    save(rows.some(r=>r.id===row.id)?rows.map(r=>r.id===row.id?row:r):[...rows,row]);
    if(filter&&filter!==row.state)setFilter(row.state);
   }catch{setError('Use positive dollar amounts or zero, with up to two decimal places.');}
  }}>
   <div style={{display:'grid',gap:10,gridTemplateColumns:'repeat(auto-fit,minmax(min(210px,100%),1fr))'}}>
    <label>Application state<select style={{display:'block',width:'100%'}} name="state" value={edit.state} onChange={e=>setEdit({...edit,state:e.target.value})}>{states.map(s=><option key={s}>{s}</option>)}</select></label>
    <label>Hunt or license<input style={{display:'block',width:'100%'}} required name="title" defaultValue={edit.name} maxLength={150}/></label>
    <label>Apply by<input style={{display:'block',width:'100%',minWidth:0}} required type="date" min="2000-01-01" max="2099-12-31" name="target" defaultValue={edit.date}/></label>
    {(['upfront','extra'] as const).map(field=><label key={field}>{field==='upfront'?'Due up front ($)':'Additional if drawn ($)'}<input style={{display:'block',width:'100%'}} type="number" name={field} min="0" max="9999999.99" step=".01" inputMode="decimal" defaultValue={edit[field]===null?'':edit[field]/100}/></label>)}
   </div>
   <p><a href={'/api/state?code='+edit.state+'&next=%2Fplanner'} target="_blank" rel="noreferrer">Review {edit.state} planner</a></p>
   <button type="submit" className="btn">Save application</button>{' '}<button type="button" className="btn" onClick={()=>{setEdit(null);setError('');}}>Cancel</button>
  </form>}
  {groups.map(year=>{
   const annual=visible.filter(r=>r.date.startsWith(year));
   return <article key={year}>
    <h3>{year} · {filter||'All states'}</h3>
    {(['upfront','extra'] as const).map(field=>{
     const b=budget(annual,field);
     return <div key={field}>{field==='upfront'?'Up front':'Additional if all drawn'} · <strong>{money(b.total)}</strong>{b.missing>0?' · '+b.missing+' missing':''}</div>;
    })}
    {annual.map(row=><div key={row.id} style={{marginBlock:12,borderTop:'1px solid #80808055',paddingTop:10}}>
     <b>{row.date} · {row.state} · {row.name}</b>
     <p className="small">{money(row.upfront)} up front · {money(row.extra)} extra if drawn</p>
     <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
      <label><input type="checkbox" checked={row.submitted} onChange={()=>save(rows.map(r=>r.id===row.id?{...r,submitted:!r.submitted}:r))}/> Submitted</label>
      <button className="btn small" onClick={()=>editing(row)}>Edit application</button>
      {remove===row.id?<><button className="btn small" onClick={()=>save(rows.filter(r=>r.id!==row.id))}>Confirm removal</button><button className="btn small" onClick={()=>setRemove('')}>Cancel</button></>:<button className="btn small" onClick={()=>setRemove(row.id)}>Remove application</button>}
     </div>
    </div>)}
   </article>;
  })}
 </section>;
}
