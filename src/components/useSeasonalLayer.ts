'use client';
import {useEffect} from 'react';
import type {Map as RoadMap,FilterSpecification} from 'maplibre-gl';
import {mvumVehicleStatus} from '@/lib/mvumSeason';

const layer='pilot-fs-seasonal-x';
const full=['passengervehicle','highclearancevehicle'];
export function removeSeasonalLayer(map:RoadMap){
 if(map.getLayer(layer))map.removeLayer(layer);
}

// Use the same loaded roads as the map, including roads outside the unit.
export function useSeasonalLayer(map:RoadMap|null,ready:boolean,source:string,icon:string,
 clock:Date,roads:boolean,trails:boolean){
 useEffect(()=>{
  if(!ready||!map?.getSource(source)||!map.hasImage(icon))return;
  const month=clock.getUTCMonth()+1,day=clock.getUTCDate();
  let previous='';
  function update(){
   if(!map?.getSource(source))return;
   const closedRoads=new Set<string>(),closedTrails=new Set<string>();
   for(const {properties:p} of map.querySourceFeatures(source)){
    if(p.kind!=='fs_road'&&p.kind!=='fs_trail')continue;
    const fullSize=p.kind==='fs_road'||full.some(k=>String(p[k]).toLowerCase()==='open');
    if(!(fullSize?roads:trails))continue;
    if(mvumVehicleStatus(p,fullSize?full:['motorcycle','atv'],month,day)==='closed')
     (p.kind==='fs_road'?closedRoads:closedTrails).add(String(p.source_id));
   }
   const filter:FilterSpecification=['any',
    ['all',['==',['get','kind'],'fs_road'],['in',['get','source_id'],['literal',[...closedRoads].sort()]]],
    ['all',['==',['get','kind'],'fs_trail'],['in',['get','source_id'],['literal',[...closedTrails].sort()]]],
   ];
   const next=JSON.stringify(filter);
   if(previous===next)return;
   previous=next;
   if(map.getLayer(layer))map.setFilter(layer,filter);
   else map.addLayer({id:layer,type:'symbol',source,filter,minzoom:10,layout:{
    'symbol-placement':'line','symbol-spacing':65,'icon-image':icon,'icon-allow-overlap':true,'icon-ignore-placement':true,
   }},'units-line');
  }
  const onSource=(event:{sourceId?:string;sourceDataType?:string})=>{
   if(event.sourceId===source&&event.sourceDataType==='content')update();
  };
  update();
  map.on('sourcedata',onSource);
  map.on('moveend',update);
  return ()=>{map.off('sourcedata',onSource);map.off('moveend',update);removeSeasonalLayer(map);};
 },[map,ready,source,icon,clock,roads,trails]);
}
