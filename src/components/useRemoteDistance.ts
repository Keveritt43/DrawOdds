'use client';

import {useEffect,useState} from 'react';
import type {Map as MlMap} from 'maplibre-gl';
import type {RemoteGrid} from '@/lib/remoteDistance';

export function useRemoteDistance(map:MlMap|null,state:string,grid:RemoteGrid|undefined,enabled:boolean,seasonal:boolean,publicPixels?:Uint8ClampedArray){
 const [day,setDay]=useState('');
 const [retry,setRetry]=useState(0);
 const [result,setResult]=useState<{id:string,bands?:Uint8Array}>();
 useEffect(()=>{
  if(!map)return;
  const el=map.getContainer();
  function update(){setDay(el.dataset.roadDate??'');}
  update();
  el.addEventListener('road-date-change',update);
  return ()=>el.removeEventListener('road-date-change',update);
 },[map]);
 const date=seasonal?day:'';
 const id=JSON.stringify([state,grid?.corners,grid?.width,grid?.height,date,retry,!!publicPixels]);
 useEffect(()=>{
  if(!enabled||!grid||!map||(seasonal&&!date))return;
  let worker:Worker;
  try{
   worker=new Worker(new URL('../lib/remoteDistance.worker.ts',import.meta.url));
  }catch{setResult({id});return;}
  worker.onmessage=({data})=>{
   setResult(data.bands?.length===grid.width*grid.height?{id,bands:data.bands}:{id});
   worker.terminate();
  };
  worker.onerror=()=>{setResult({id});worker.terminate();};
  worker.postMessage({state,grid,day:date,publicPixels});
  return ()=>worker.terminate();
 },[enabled,map,state,id,grid,date,seasonal,publicPixels]);
 const active=enabled&&(!seasonal||date)&&result?.id===id;
 return {day,bands:active?result?.bands:undefined,failed:!!active&&!result?.bands,retry:()=>setRetry(n=>n+1)};
}
