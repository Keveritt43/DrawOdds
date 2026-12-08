'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { readExplorerView, writeExplorerView, type ExplorerView } from '@/lib/idExplorerView';
import { mapViewId, MAP_VIEW_NAME_LIMIT, statewideMapHref, type SavedMapView } from '@/lib/savedMapViews';
import { STATES, type StateCode } from '@/lib/states';

type ViewResponse = { owner?: string; views?: SavedMapView[]; saved?: SavedMapView | null; error?: string };

async function changeView(owner: string, change: object) {
 const response = await fetch('/api/map-views', {
  method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({owner, ...change}),
 });
 const result: ViewResponse = await response.json();
 if (!response.ok || !result.views) throw new Error(result.error ?? 'Could not save your map view. Try again.');
 return {views:result.views, saved:result.saved};
}

const activeKey = (state: StateCode) => 'drawodds:active-map-view:'+state;
function activeView(state: StateCode, id?: string) {
 try {
  if (id) sessionStorage.setItem(activeKey(state), id);
  return sessionStorage.getItem(activeKey(state));
 } catch { return null; }
}

export function SavedMapViews({ state, enabled, settings, onApply, legacyRestore }:{
 state: StateCode; enabled: boolean; settings: ExplorerView; onApply: (settings: ExplorerView)=>void;
 legacyRestore?: ()=>void;
}) {
 const [owner,setOwner] = useState<string|null|undefined>(undefined);
 const [views,setViews] = useState<SavedMapView[]>([]);
 const [selected,setSelected] = useState('');
 const [draft,setDraft] = useState<{entry: SavedMapView | null; name: string} | null>(null);
 const [details,setDetails] = useState(false);
 const [busy,setBusy] = useState(false);
 const [message,setMessage] = useState('');
 const applied = useRef(false);
 const applyRef = useRef(onApply);
 useEffect(()=>{applyRef.current=onApply;},[onApply]);

 function apply(entry: SavedMapView) {
  const parsed = readExplorerView(entry.settings);
  if (parsed) {
   applied.current=true;
   activeView(state, entry.id);
   setSelected(entry.id);
   applyRef.current(parsed);
  }
 }

 useEffect(()=>{
  if (!enabled) return;
  const url = new URL(window.location.href);
  const requested = mapViewId(url.searchParams.get('view'));
  const editing = url.searchParams.get('editView') === '1';
  const resume = requested ?? (url.searchParams.get('explore') === '1' ? null : activeView(state));
  const id = resume ? mapViewId(resume) : null;
  if (requested) setDetails(true);
  const controller = new AbortController();
  void fetch('/api/map-views',{cache:'no-store',signal:controller.signal}).then(async res=>{
   if (res.status===401) {setOwner(null);return;}
   if (!res.ok) throw new Error('Could not load your saved map views. Reopen the explorer to try again.');
   const data: ViewResponse = await res.json();
   if (controller.signal.aborted) return;
   setOwner(data.owner ?? null);
   setViews(data.views ?? []);
   const entry=data.views?.find(item=>item.state===state&&item.id===id);
   if (entry) {
    const parsed=readExplorerView(entry.settings);
    if (parsed && !applied.current) {
     applied.current=true;
     activeView(state,entry.id);
     setSelected(entry.id);
     applyRef.current(parsed);
    }
    if (editing) setDraft({entry,name:entry.name});
   } else if (requested) {
    setMessage('This saved view is unavailable in this account or state.');
   }
  }).catch(error=>{if(!controller.signal.aborted)setMessage(error.message);});
  return ()=>controller.abort();
 },[enabled,state]);

 function signInHref() {
  const url = new URL(window.location.href);
  for(const [key,value] of new URLSearchParams(writeExplorerView(settings))) url.searchParams.set(key,value);
  url.searchParams.delete('view');
  url.searchParams.delete('editView');
  return '/login?next='+encodeURIComponent(url.pathname+url.search+url.hash);
 }

 async function save(event: FormEvent) {
  event.preventDefault();
  if (!draft || !owner || busy) return;
  setBusy(true);setMessage('');
  try {
   const {entry,name}=draft;
   const result=await changeView(owner,{action:entry?'update':'create',state,name,
    id:entry?.id,version:entry?.version,settings:writeExplorerView(settings)});
   setViews(result.views);
   if (result.saved) {
    applied.current=true;
    activeView(state,result.saved.id);
    setSelected(result.saved.id);
    const url=new URL(window.location.href);
    url.searchParams.set('view',result.saved.id);
    url.searchParams.delete('editView');
    for (const key of new URLSearchParams(writeExplorerView(settings)).keys()) url.searchParams.delete(key);
    window.history.replaceState(null,'',url.pathname+url.search+url.hash);
   }
   setDraft(null);setMessage('Map view saved to your account.');
  } catch (error) {
   setMessage(error instanceof Error?error.message:'Could not save your map view.');
  } finally {setBusy(false);}
 }

 const entries=views.filter(view=>view.state===state);
 const current=entries.find(view=>view.id===selected);
 return <details className="map-control-group" open={details} onToggle={e=>{
  if(e.target===e.currentTarget) {
   setDetails(e.currentTarget.open);
  }
 }}>
  <summary>Saved map views</summary>
  {owner===undefined&&!message&&<p className="small muted">Loading saved map views…</p>}
  {owner===null&&<p className="small"><a href="/login" onClick={e=>{e.preventDefault();window.location.assign(signInHref());}}>Sign in to save map views</a></p>}
  {owner&&<>
   <p className="small muted">Use saved views anywhere in {STATES[state].name}.</p>
   {entries.length>0&&<label>Saved view <select value={selected} onChange={e=>{
    const entry=entries.find(item=>item.id===e.currentTarget.value);
    setDraft(null);
    if(entry)apply(entry);else setSelected('');
   }}>
    <option value="">Choose a view</option>
    {entries.map(entry=><option key={entry.id} value={entry.id}>{entry.name}</option>)}
   </select></label>}
   <div className="preset-actions" style={{margin:'8px 0'}}>
    <button type="button" className="btn small" disabled={busy} onClick={()=>setDraft({entry:null,name:''})}>Save as new view</button>
    {current&&<button type="button" className="btn small" disabled={busy} onClick={()=>setDraft({entry:current,name:current.name})}>Edit saved view</button>}
    <Link href={'/account#map-views-'+state.toLowerCase()} className="btn small">Manage in account</Link>
   </div>
   {draft&&<form onSubmit={save}>
    <label>View name <input value={draft.name} required maxLength={MAP_VIEW_NAME_LIMIT}
     onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
    <div className="preset-actions" style={{margin:'8px 0'}}>
     <button type="submit" className="btn primary small" disabled={busy}>{draft.entry?'Save changes':'Save view'}</button>
     <button type="button" className="btn small" disabled={busy} onClick={()=>setDraft(null)}>Cancel</button>
    </div>
   </form>}
  </>}
  {legacyRestore&&<button type="button" className="btn small" onClick={legacyRestore}>Restore old device view</button>}
  {message&&<p className="small" role="status">{message}</p>}
 </details>;
}

export function AccountMapViews({state,owner,initial}:{state:StateCode;owner:string|null;initial:SavedMapView[]}) {
 const [views,setViews]=useState(initial);
 const [pending,setPending]=useState<string|null>(null);
 const [confirm,setConfirm]=useState<string|null>(null);
 const [message,setMessage]=useState('');
 async function remove(entry:SavedMapView) {
  if(!owner||pending)return;
  setPending(entry.id);setMessage('');
  try {
   const result=await changeView(owner,{action:'delete',id:entry.id,version:entry.version});
   setViews(result.views.filter(view=>view.state===state));setConfirm(null);
   if(activeView(state)===entry.id) try{sessionStorage.removeItem(activeKey(state));}catch{}
   setMessage('Map view deleted.');
  } catch(error) {
   setMessage(error instanceof Error?error.message:'Could not delete this map view.');
  } finally {setPending(null);}
 }
 if(!owner)return <p className="small muted"><Link href="/login">Sign in</Link> to save and manage map views.</p>;
 return <div>
  {!views.length?<p className="small muted">No saved map views for this state yet.</p>:
   <ul className="preset-list">{views.map(entry=><li key={entry.id}>
    <Link href={statewideMapHref(state,entry.id)} prefetch={false}>{entry.name}</Link>
    <span className="preset-actions">
     <Link className="btn small" href={statewideMapHref(state,entry.id,true)} aria-label={'Edit '+entry.name} prefetch={false}>Edit</Link>
     {confirm===entry.id ? <>
      <button className="btn small" type="button" disabled={pending!==null} onClick={()=>void remove(entry)}>Confirm delete</button>
      <button className="btn small" type="button" disabled={pending!==null} onClick={()=>setConfirm(null)}>Cancel</button>
     </>:<button className="btn small" type="button" disabled={pending!==null} aria-label={'Delete '+entry.name} onClick={()=>setConfirm(entry.id)}>Delete</button>}
    </span>
   </li>)}</ul>}
  <Link className="small" href={statewideMapHref(state)}>Explore {STATES[state].name} map</Link>
  {message&&<p className="small" role="status">{message}</p>}
 </div>;
}
