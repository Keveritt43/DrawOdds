'use client';
import {useEffect,useState} from 'react';
import {Popup,type GeoJSONSource,type Map as RoadMap,type MapMouseEvent} from 'maplibre-gl';
import CommunityRoads,{communityLayers} from './CommunityRoads';
import {communityGapKeys} from '@/lib/gapContext';
import {communityNote} from '@/lib/communityRoads';
import {roadHits} from '@/lib/roadHits';
import {reviewNote,gapLinks} from '@/lib/roadChecks';

import {gapPhotoPanel} from './gapPhotoPanel';
import {photoFilters,photoKeys} from '@/lib/gapPhotos';

const checks=[
 {id:'road-check-gates',label:'Agency gates',color:'#9a4b03',suffix:'gates'},
 {id:'road-check-gaps',label:'Road gaps near public land',color:'#7134a3',suffix:'gaps'},
 {id:'road-check-other-gaps',label:'Other road gaps',color:'#4952ad',suffix:'other-gaps',states:['ID','MT']},
 {id:'road-check-crossings',label:'Railroad crossings',color:'#6b4535',suffix:'crossings',states:['ID','MT']},
 {id:'road-check-observations',label:'Montana DOT field notes',color:'#bd3d27',suffix:'observations',states:['MT']},
];
const layers=checks.map(c=>c.id);

export function checkPopup(map:RoadMap,event:MapMouseEvent){
 const visible=[...layers,...communityLayers].filter(id=>map.getLayer(id)&&map.getLayoutProperty(id,'visibility')!=='none');
 if(!visible.length)return false;
 const hits=roadHits(map,event.point,visible);
 const hit=hits[0];
 if(!hit)return false;
 const content=document.createElement('div');
 content.style.cssText='color:#222;max-height:42vh;overflow:auto;overflow-wrap:anywhere';
 const seen=new Set<string>();
 for(const row of hits){
  const p=row.properties;
  const community=row.source==='community-roads';
  const note=community?communityNote(p):reviewNote(p,map.getContainer().dataset.roadDate||'');
  const key=p.kind+'/'+(p.source_id??JSON.stringify(row.geometry));
  if(!note||seen.has(key))continue;
  seen.add(key);
  const heading=document.createElement('strong');
  heading.textContent=note.title;
  content.append(heading);
  const photo=p.kind==='gap'&&gapPhotoPanel(p.reviewKey);
  for(const text of note.lines){
   if(!text)continue;
   const line=document.createElement('div');
   line.textContent=text;
   content.append(line);
   if(photo&&!photo.parentNode)content.append(photo);
  }
  if(p.kind==='gap')for(const ref of gapLinks(p,row.geometry.type==='Point'?row.geometry.coordinates:undefined)){
   const link=document.createElement('a');
   link.href=ref.url;link.target='_blank';link.rel='noopener noreferrer';
   link.textContent=ref.title;
   content.append(link,document.createElement('br'));
  }
  if(note.url){
   const a=document.createElement('a');
   a.href=note.url;a.target='_blank';a.rel='noopener noreferrer';
   a.textContent=community?'View OpenStreetMap record':p.kind==='fra'?'View federal crossing record':'View agency record '+p.source_id;
   content.append(a);
  }
  content.append(document.createElement('br'));
 }
 if(!seen.size)return false;
 const [x,y]=hit.geometry.type==='Point'?hit.geometry.coordinates:[event.lngLat.lng,event.lngLat.lat];
 new Popup({className:'road-popup',maxWidth:'min(285px,80vw)'}).setLngLat([x,y]).setDOMContent(content).addTo(map);
 return true;
}

type Miles={name:string;sampled_miles:number;public_match:number;private_match:number;unknown:number;conflict:number;signed_only:number;private_code_only:number;county_number_only:number};
type Report={state:string;total:Miles;county:Miles[];unit:Miles[]};

function Coverage({state}:{state:string}){
 const [open,setOpen]=useState(false);
 const [report,setReport]=useState<Report>();
 const [failed,setFailed]=useState(false);
 const [area,setArea]=useState('');
 useEffect(()=>{
  if(!open||report)return;
  const controller=new AbortController();
  setFailed(false);
  fetch('/road-facilities/'+state.toLowerCase()+'-coverage.json?v=3',{signal:controller.signal})
   .then(r=>{if(!r.ok)throw Error();return r.json();})
   .then(data=>{if(data.state!==state)throw Error();setReport(data);})
   .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return ()=>controller.abort();
 },[state,open,report]);
 const row=report&&(area?([...report.county,...report.unit])[Number(area)]:report.total);
 const miles=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:n>0&&n<0.1?2:1});
 return <details className="small" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary style={{cursor:'pointer'}}>Road coverage · {state}</summary>
  {report&&row?<div>
   <select aria-label="Road coverage area" style={{maxWidth:'100%',minHeight:42}} value={area} onChange={e=>setArea(e.target.value)}>
    <option value="">Statewide</option>
    <optgroup label="Counties">{report.county.map((r,i)=><option key={i} value={i}>{r.name} County</option>)}</optgroup>
    <optgroup label="Hunt areas">{report.unit.map((r,i)=><option key={i} value={i+report.county.length}>Area {r.name}</option>)}</optgroup>
   </select>
   {row.sampled_miles>0?<div>
    <strong>{miles(row.unknown)} of {miles(row.sampled_miles)} sampled miles unresolved</strong>
    <div>Public match · {miles(row.public_match)} mi</div>
    <div>Private match · {row.private_match?miles(row.private_match)+' mi':'none found'}</div>
    <div>Conflicting records · {miles(row.conflict)} mi</div>
    <div>National codes only · {miles(row.signed_only)} mi signed highways, {miles(row.county_number_only)} mi numbered county roads, {miles(row.private_code_only)} mi marked private</div>
   </div>:<div>No sampled road miles here.</div>}
   <p>December 2026{state==='MT'&&' · Antelope 620 updated January 2027'} · USGS road miles compared with agency maps within 10 m. Roads found only on agency maps are excluded. A match doesn’t establish a right to drive. Private listings are incomplete. Gray means check before driving.</p>
  </div>:failed?'Coverage unavailable. Reopen to retry.':'Loading coverage…'}
 </details>;
}

export default function RoadChecks({map,ready,state}:{map:RoadMap|null;ready:boolean;state:string}){
 const [focus,setFocus]=useState('');
 const detailed=state==='ID'||state==='MT';
 const [enabled,setEnabled]=useState(()=>checks.map((_,i)=>i===0));
 useEffect(()=>{
  if(!map||!ready)return;
  const active=checks.filter(c=>!c.states||c.states.includes(state));
  for(const {id,color,suffix} of active){
   map.addSource(id,{type:'geojson',data:(suffix==='observations'||suffix==='crossings')?{type:'FeatureCollection',features:[]}:'/road-facilities/'+state.toLowerCase()+'-'+suffix+'.geojson'+(detailed?'?v=9':'')});
   map.addLayer({id,source:id,type:'circle',minzoom:11,layout:{visibility:'none'},
    paint:{'circle-color':suffix==='crossings'?['match',['get','classification'],'Private','#b52c38',color]:color,'circle-radius':7,'circle-stroke-color':'white','circle-stroke-width':2}});
  }
  return ()=>active.forEach(({id})=>{
   if(map.getLayer(id))map.removeLayer(id);
   if(map.getSource(id))map.removeSource(id);
  });
 },[map,ready,state,detailed]);
 useEffect(()=>{
  if(!map||!ready||!detailed)return;
  const keys=photoKeys(focus);
  for(const id of ['road-check-gaps','road-check-other-gaps']){
   if(!map.getLayer(id))continue;
   if(keys)map.setFilter(id,['in',['get','reviewKey'],['literal',keys]]);
   else if(focus==='unresolved')map.setFilter(id,['all',['has','roadReview'],['!=',['get','roadReview'],'match'],
    ['!', ['in',['get','reviewKey'],['literal',communityGapKeys]]]]);
   else if(['match','possible','partial','break'].includes(focus))map.setFilter(id,['==',['get','roadReview'],focus]);
   else if(focus==='private')map.setFilter(id,['any',['has','checkPrivate'],['has','crossingCaution'],['==',['get','private'],true],['has','privateSpan'],['has','bendPrivate'],['has','countyPrivate']]);
   else if(focus==='privateSpan')map.setFilter(id,['any',['has','privateSpan'],['has','bendPrivate'],['has','countyPrivate']]);
   else if(focus==='roadWarning')map.setFilter(id,['any',['has','checkCaution'],['has','recLimit'],['has','trailNote'],['has','crossingCaution'],['has','roadWarning'],['has','bendPrivate'],['has','bendLimit'],['has','countyPrivate']]);
   else if(focus==='spanMatch')map.setFilter(id,['any',['==',['get','checkShape'],'straight'],['has','spanMatch'],['has','recStraight']]);
   else if(focus==='bend')map.setFilter(id,['any',['==',['get','checkShape'],'bend'],['has','bend'],['has','recBend']]);
   else if(focus==='noSpan')map.setFilter(id,['!', ['any',['has','checkShape'],['has','spanMatch'],['has','bend'],['has','recStraight'],['has','recBend']]]);
   else if(focus==='rightArea')map.setFilter(id,['any',['has','forestRight'],['has','easementNote']]);
   else if(focus==='roadOwner')map.setFilter(id,['any',['has','roadOwner'],['has','checkOwner']]);
   else if(focus==='unlisted')map.setFilter(id,['!', ['any',['has','roadOwner'],['has','checkOwner']]]);
   else map.setFilter(id,focus?['has',focus]:null);
  }
 },[map,ready,detailed,state,focus]);
 useEffect(()=>{
  if(!enabled[1]&&[...photoFilters.map(f=>f.value),'unresolved','match','possible','partial','break','endPair','allPrivateSamples','checkCrossing'].includes(focus))setFocus('');
 },[enabled,focus]);
 const crossings=enabled[3];
 useEffect(()=>{
  if(!map||!ready||!detailed||!crossings)return;
  map.getSource<GeoJSONSource>('road-check-crossings')?.setData('/road-facilities/'+state.toLowerCase()+'-crossings.geojson');
 },[map,ready,detailed,state,crossings]);
 const notesEnabled=enabled[4];
 useEffect(()=>{
  if(!map||!ready||state!=='MT'||!notesEnabled)return;
  const source=map.getSource<GeoJSONSource>('road-check-observations');
  source?.setData('/road-facilities/mt-observations.geojson');
 },[map,ready,state,notesEnabled]);
 useEffect(()=>{
  if(map&&ready)layers.forEach((id,i)=>{
   if(map.getLayer(id))map.setLayoutProperty(id,'visibility',enabled[i]?'visible':'none');
  });
 },[map,ready,state,enabled]);
 return <>
  <div style={{display:'flex',flexWrap:'wrap',gap:10,marginTop:6}}>
   {checks.map(({id,states,label,color},i)=>states&&!states.includes(state)?null:<label key={id}>
    <input type="checkbox" checked={enabled[i]} onChange={()=>setEnabled(old=>old.map((v,j)=>i===j?!v:v))}/>
    <span aria-hidden="true" style={{color}}> ● </span>{label}
   </label>)}
  </div>
  {detailed&&enabled[1]&&<div className="small">
   <a href={'/road-photos/review.html#'+state} target="_blank" rel="noopener noreferrer">Browse {state} road gap photos</a> · Photos can’t confirm permission to drive.
  </div>}
  {detailed&&(enabled[1]||enabled[2])&&<label className="small" style={{display:'block',marginTop:6}}>
   Show road gaps
   <select style={{display:'block',maxWidth:'100%',minHeight:42}} value={focus} onChange={e=>setFocus(e.target.value)}>
    <option value="">All selected gaps</option>
    <option value="spanMatch">Line follows the straight gap</option>
    <option value="bend">Curved route reaches both ends</option>
    <option value="adjoiningNote">Adjoining road sections</option>
    <option value="approaches">Federal routes at road ends</option>
    {state==='MT'&&<option value="countyStatus">County road status</option>}
    <option value="recNote">{state==='ID'?'Idaho recreation routes':'Lewis and Clark County road map'}</option>
    {state==='ID'&&<option value="crossingCaution">Unverified private crossing</option>}
    <option value="rightArea">Right of way or easement overlaps gap</option>
    <option value="noSpan">No matching agency route</option>
    {enabled[1]&&<optgroup label="Further checks near public land">
     <option value="unresolved">No agency or community match</option>
     {photoFilters.map(f=><option key={f.value} value={f.value}>Photo · {f.label}</option>)}
     <option value="match">Additional agency matches</option>
     <option value="possible">Possible bends to verify</option>
     <option value="partial">Road nearby, connection unclear</option>
     <option value="endPair">Two separate mapped road ends</option>
     <option value="break">No road found near the middle</option>
     <option value="allPrivateSamples">{state==='ID'?'Private land at all three checks':'Private or unknown at all three checks'}</option>
     <option value="checkCrossing">Possible water or rail crossing</option>
    </optgroup>}
    {state==='MT'&&<option value="privateSpan">Private road between ends</option>}
    <option value="limitedSpan">Restriction follows the gap</option>
    {state==='ID'&&<option value="bendLimit">Vehicle cautions on bends</option>}
    {state==='ID'&&<option value="endOwners">Owner listed at a road end</option>}
    <option value="roadOwner">Road owner listed across the gap</option>
    <option value="unlisted">Road owner unconfirmed</option>
    <option value="private">Private road evidence nearby</option>
    <option value="privateLand">{state==='MT'?'Private or unknown land nearby':'Private land nearby'}</option>
    <option value="roadWarning">Vehicle cautions nearby</option>
   </select>
  </label>}
  <div className="small muted">
   Zoom in and tap a dot. Gate records are incomplete and may have changed.
   {(enabled[1]||enabled[2]&&(state==='ID'||state==='MT'))&&' Road gaps mark unconfirmed connections. Straight matches stay within 33 ft of the gap. Curved routes come within 10 ft of each end. Check permission before driving.'}
   {detailed&&enabled[1]&&focus==='unresolved'&&<> Checked against agency maps and <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>. A road may still exist.</>}
   {detailed&&crossings&&' Red railroad dots mark private crossings. Brown dots mark public crossings. Check the approach roads separately.'}
   {state==='MT'&&notesEnabled&&' Montana DOT observations date from 2005–2025. Conditions may have changed.'}
  </div>
  {detailed&&<CommunityRoads key={'community-'+state} map={map} ready={ready} state={state}/>}
  <Coverage key={state} state={state}/>
 </>;
}
