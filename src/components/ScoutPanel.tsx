'use client';

import {useEffect,useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import maplibregl,{type Map as MlMap,type ControlPosition} from 'maplibre-gl';
import {gpsFix,measure,parseScouts,scoutKey,type ScoutItem} from '@/lib/scouting';
import {offlineUnit} from '@/lib/offlineUnit';
import './scout.css';

type Props={map:MlMap;states:string[];unit?:string;close:()=>void};
function ScoutPanel({map,states,unit,close}:Props){
 const [items,setItems]=useState<ScoutItem[]>([]);
 const [draft,setDraft]=useState<ScoutItem|null>(null);
 const [error,setError]=useState('');
 const [pending,setPending]=useState(false);
 const [first,setFirst]=useState('');
 const [second,setSecond]=useState('');
 const [include,setInclude]=useState(false);
 const [remove,setRemove]=useState('');
 const active=useRef(true);
 const panel=useRef<HTMLElement>(null);
 useEffect(()=>{if(panel.current)panel.current.scrollTop=0;},[draft?.id,error]);
 const pins=items.filter(p=>p.kind==='pin');
 const a=pins.find(p=>p.id===first),b=pins.find(p=>p.id===second);
 const result=a&&b?measure(a,b):null;
 function refresh(){
  try{setItems(parseScouts(localStorage.getItem(scoutKey)).filter(p=>states.includes(p.state)));}
  catch{setError('Browser storage unavailable or unreadable. Existing records were left alone.');}
 }
 useEffect(()=>{
  active.current=true;
  refresh();
  const listener=()=>refresh();
  window.addEventListener('storage',listener);
  window.addEventListener('scouting-change',listener);
  return ()=>{active.current=false;window.removeEventListener('storage',listener);window.removeEventListener('scouting-change',listener);};
 },[states]);
 useEffect(()=>{
  const markers=items.filter(p=>p.kind==='pin').map(p=>{
   const marker=new maplibregl.Marker({color:'#ea5813',scale:.8}).setLngLat([p.lng,p.lat]).addTo(map);
   const el=marker.getElement();el.title=p.name;el.style.pointerEvents='none';
   return marker;
  });
  return ()=>markers.forEach(m=>m.remove());
 },[map,items]);
 function write(p:ScoutItem,deleting=false){
  try{
   const all=parseScouts(localStorage.getItem(scoutKey));
   const previous=items.find(r=>r.id===p.id);
   if(JSON.stringify(previous)!==JSON.stringify(all.find(r=>r.id===p.id))){
    refresh();setError('This record changed. Reopen it to try again.');return;
   }
   const keep=all.filter(r=>r.id!==p.id);
   const raw=JSON.stringify(deleting?keep:[p,...keep]);
   parseScouts(raw);
   localStorage.setItem(scoutKey,raw);
   window.dispatchEvent(new Event('scouting-change'));
   setDraft(null);setRemove('');setError('');
  }catch{setError('Could not save. Check available browser storage.');}
 }
 function create(kind:ScoutItem['kind'],gps=false){
  const center=map.getCenter().wrap();
  const point:ScoutItem={id:crypto.randomUUID(),state:states[0],name:'',note:'',kind,zoom:map.getZoom(),lng:center.lng,lat:center.lat,accuracy:null,feet:null};
  setError('');
  if(!gps){setDraft(point);return;}
  if(!navigator.geolocation){setError('GPS unavailable. Try the map center.');return;}
  setPending(true);
  navigator.geolocation.getCurrentPosition(pos=>{
   if(!active.current)return;
   const fix=gpsFix(pos.coords);
   map.jumpTo({center:[fix.lng,fix.lat],zoom:15});
   setPending(false);setDraft({...point,...fix,zoom:15});
  },()=>{if(active.current){setPending(false);setError('No GPS fix. Check location permissions or use the map center.');}},
  {enableHighAccuracy:true,timeout:15000,maximumAge:0});
 }
 const coordinates=(p:ScoutItem)=>p.lat.toFixed(6)+', '+p.lng.toFixed(6);
 return <section ref={panel} className="scout-panel" aria-label="Scouting tools" onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')close();}}>
  <div className="scout-row"><strong>Scouting tools</strong><button onClick={close} aria-label="Close scouting tools">×</button></div>
  <p>Saved on this browser only, visible to anyone using it. Clearing site data removes them.</p>
  {error&&<p role="alert">{error}</p>}
  {draft?<form onSubmit={e=>{
   e.preventDefault();
   const fields=new FormData(e.currentTarget);
   const height=String(fields.get('height')??'').trim();
   const name=String(fields.get('name')).trim();
   if(!name){setError('Enter a name.');return;}
   write({...draft,name,note:String(fields.get('note')),feet:height?Number(height):null});
  }}>
   <p>{draft.kind==='pin'?'Waypoint':'Scouting area'} · {coordinates(draft)}{draft.accuracy!==null?' · GPS accuracy about '+draft.accuracy+' ft':''}</p>
   {states.length>1&&<label>State<select value={draft.state} onChange={e=>setDraft({...draft,state:e.target.value})}>{states.map(st=><option key={st}>{st}</option>)}</select></label>}
   <label>Name<input required name="name" maxLength={70} defaultValue={draft.name}/></label>
   <label>Notes<textarea name="note" maxLength={600} defaultValue={draft.note}/></label>
   {draft.kind==='pin'&&<label>Elevation in feet (optional)<input type="number" name="height" step="any" min={-2000} max={30000} defaultValue={draft.feet??''}/></label>}
   <div className="scout-row"><button type="submit">Save</button><button type="button" onClick={()=>{setDraft(null);setError('');}}>Cancel</button></div>
  </form>:<>
  <p>Pan the map to center the crosshair. Save an area to return to its center and zoom. Close tools to hide pins.</p>
  <div className="scout-row">
   <button type="button" disabled={pending} onClick={()=>create('pin')}>Pin center</button>
   <button type="button" disabled={pending} onClick={()=>create('pin',true)}>{pending?'Locating…':'Pin GPS'}</button>
   <button type="button" disabled={pending} onClick={()=>create('area')}>Save area</button>
  </div>
  {unit&&<details><summary>Offline unit map</summary>
   <p>Download a north-up PNG with the unit outline and coordinate grid. No imagery, roads or live location. Open it in Files before leaving coverage.</p>
   <label><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/> Include waypoint names and coordinates</label>
   <button type="button" onClick={()=>offlineUnit(map,states[0],unit,include?pins:[]).catch(e=>setError(e.message))}>Download unit map</button>
  </details>}
  <details><summary>Measure between waypoints</summary>
   {pins.length<2?<p>Save two pins to measure distance. Enter both elevations or use GPS altitude when available.</p>:<>
    {['From','To'].map((label,i)=><label key={label}>{label}<select value={i?second:first} onChange={e=>(i?setSecond:setFirst)(e.target.value)}>
     <option value="">Choose waypoint</option>{pins.map(p=><option value={p.id} key={p.id}>{p.name} · {p.state}</option>)}
    </select></label>)}
    {result&&<p role="status">{result.miles.toFixed(2)} mi straight line · {result.change===null?'Elevation change unavailable':Math.round(result.change)+' ft net elevation change'}. GPS altitude can vary.</p>}
   </>}
  </details>
  <strong>Saved here ({items.length})</strong>
  {items.map(p=><article key={p.id}>
   <strong>{p.name}</strong> · {p.state} {p.kind==='area'?'area':'pin'}
   <div>{coordinates(p)}{p.feet!==null?' · '+p.feet+' ft':''}</div>
   {p.note&&<p>{p.note}</p>}
   <div className="scout-row">
    {remove===p.id?<><button onClick={()=>write(p,true)}>Confirm delete</button><button onClick={()=>setRemove('')}>Cancel</button></>:<>
     <button type="button" onClick={()=>map.jumpTo({center:[p.lng,p.lat],zoom:p.zoom})}>Show</button>
     <button type="button" disabled={pending} onClick={()=>{setDraft(p);setError('');}}>Edit</button>
     <button type="button" onClick={()=>setRemove(p.id)}>Delete</button>
    </>}
   </div>
  </article>)}
  </>}
 </section>;
}

export function addScouting(map:MlMap,position:ControlPosition,states:string[],unit?:string){
 const host=document.createElement('div');
 const group=document.createElement('div');
 group.className='maplibregl-ctrl maplibregl-ctrl-group';
 const button=document.createElement('button');
 button.type='button';button.title='Scouting tools';button.setAttribute('aria-label',button.title);
 button.setAttribute('aria-expanded','false');
 button.textContent='⚑';button.style.cssText='font-size:23px;color:#17414a';
 group.appendChild(button);
 const root=createRoot(host);
 const close=()=>{button.focus({preventScroll:true});root.render(null);button.setAttribute('aria-expanded','false');host.className='';};
 button.onclick=()=>{
  if(button.getAttribute('aria-expanded')==='true'){close();return;}
  button.setAttribute('aria-expanded','true');host.className='scout-open';
  root.render(<ScoutPanel map={map} states={states} unit={unit} close={close}/>);
 };
 map.addControl({onAdd(){map.getContainer().appendChild(host);return group;},
  onRemove(){host.remove();group.remove();queueMicrotask(()=>root.unmount());}},position);
}
