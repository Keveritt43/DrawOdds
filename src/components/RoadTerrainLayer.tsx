'use client';

import {useEffect} from 'react';
import type {Map as MlMap} from 'maplibre-gl';
import type {StateCode} from '@/lib/states';
import coverage from '../../data/road-terrain-units.json';

export const roadTerrainLayerId = (area: string) => 'terrain-road-proximity-'+area;
const covered: Record<StateCode, string[]> = coverage;

export function hasRoadTerrain(state: StateCode, area: string) {
 return area === 'state' || covered[state].includes(area);
}

export function RoadTerrainLayer({map,state,area,corners,enabled}:{
 map: MlMap|null;state:StateCode;area:string;corners:number[][];enabled:boolean;
}) {
 useEffect(()=>{
  if(!map||!enabled||!hasRoadTerrain(state,area))return;
  const id=roadTerrainLayerId(area);
  const before=map.getStyle()?.layers.find(layer=>layer.id.startsWith('road-confidence-')||layer.id==='overview-stations')?.id??'units-line';
  map.addSource(id,{type:'image',url:`/road-terrain/${state.toLowerCase()}/${encodeURIComponent(area)}.png?v=13`,
   coordinates:corners as [[number,number],[number,number],[number,number],[number,number]]});
  map.addLayer({id,type:'raster',source:id,paint:{'raster-resampling':'nearest','raster-fade-duration':0}},map.getLayer(before)?before:undefined);
  return ()=>{
   if(map.getLayer(id))map.removeLayer(id);
   if(map.getSource(id))map.removeSource(id);
  };
 },[map,state,area,corners,enabled]);
 return null;
}

export function RoadTerrainKey({partial=false,state}:{partial?:boolean;state:StateCode}) {
 return <p className="small" style={{margin:'6px 0'}}>
  <span aria-hidden="true" style={{color:'#ffaa34',fontWeight:700}}>■</span>{' '}
  Potentially remote · more than 1 mile from {['ID','WA','MT','CO','WY','UT'].includes(state)?'verified roads':'verified and county roads'}{partial?' · areas with terrain data':''}
 </p>;
}
