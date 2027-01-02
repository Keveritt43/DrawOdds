'use client';

import disputed from '../../data/wa-road-ownership-conflicts.json';
import {useEffect, useState} from 'react';
import type {Feature, FeatureCollection, GeoJsonProperties, Geometry} from 'geojson';
import type {StateCode} from '@/lib/states';
import type {GeoJSONSource, Map as MlMap} from 'maplibre-gl';

type State = StateCode;
type Manifest = {tiles:string[]; tileScale:number; sources:Record<string,string>};
type Road = Feature<Geometry, GeoJsonProperties>;
type RoadCollection = FeatureCollection<Geometry, GeoJsonProperties>;
const empty: RoadCollection = {type:'FeatureCollection', features:[]};

// Fetch and decode only tiles covering the displayed approach. Keep a bounded
// cache so moving between neighboring units does not load a statewide inventory.
const manifestCache = new Map<string,Promise<Manifest>>();
const tileCache = new Map<string,Promise<Road[]>>();
const MAX_CACHED_TILES = 96;

async function requireResponse(url:string,cache:RequestCache='default') {
 const response=await fetch(url,{cache});
 if(!response.ok)throw Error(`Road data HTTP ${response.status}`);
 return response;
}

// Unit detail files can exceed what a browser will cache, which fails the whole
// download. Retry without the cache, then fall back to the statewide tiles alone.
async function getLocal(url:string):Promise<RoadCollection> {
 const load=async(cache:RequestCache)=>await (await requireResponse(url,cache)).json() as RoadCollection;
 try{return await load('default');}catch{
  try{return await load('no-store');}catch{return empty;}
 }
}

function getManifest(root:string) {
 let request=manifestCache.get(root);
 if(!request){
  request=requireResponse(`${root}/index.json?v=23`)
   .then(response=>response.json() as Promise<Manifest>)
   .catch(error=>{manifestCache.delete(root);throw error;});
  manifestCache.set(root,request);
 }
 return request;
}

function getTile(root:string,key:string) {
 const url=`${root}/${key}.json.gz?v=23`;
 let request=tileCache.get(url);
 if(request){tileCache.delete(url);tileCache.set(url,request);return request;}
 request=requireResponse(url).then(async response=>{
  if(!response.body)throw Error('Empty road tile');
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).json() as Road[];
 }).catch(error=>{tileCache.delete(url);throw error;});
 tileCache.set(url,request);
 if(tileCache.size>MAX_CACHED_TILES){
  const oldest=tileCache.keys().next().value;
  if(oldest)tileCache.delete(oldest);
 }
 return request;
}

function visibleKeys(map:MlMap,{tiles,tileScale}:Manifest,minZoom:number) {
 if(map.getZoom()<minZoom)return [];
 const bounds=map.getBounds();
 const available=new Set(tiles);
 const west=Math.floor(bounds.getWest()*tileScale),east=Math.floor(bounds.getEast()*tileScale);
 const south=Math.floor(bounds.getSouth()*tileScale),north=Math.floor(bounds.getNorth()*tileScale);
 const keys=[];
 for(let x=west;x<=east;x++)for(let y=south;y<=north;y++){
  const key=`${x}_${y}`;
  if(available.has(key))keys.push(key);
 }
 return keys;
}

export function useStateRoadTiles(map:MlMap|null,state:State, source:string, enabled:boolean, localUrl?:string, community=false) {
 const root=(community?'/community-roads/':'/access-road-tiles/')+state.toLowerCase();
 const minZoom=community?11:7.5;
 // Derive dates before rendering. Querying tiles while MapLibre replaces their
 // symbol index can leave the displayed geometry untappable after a zoom.
 const [seasonal,setSeasonal]=useState<Record<string,unknown>[]>([]);
 const [notice,setNotice]=useState('');
 const [sources,setSources]=useState<Record<string,string>>({});

 useEffect(()=>{
  if(!map||!enabled)return;
  let canceled=false, revision=0, currentKey:string|undefined;
  function publish(target:GeoJSONSource|undefined,collection:RoadCollection){
   if(!target||canceled)return;
   const next:Record<string,unknown>[]=[];
   for(const {properties:p} of collection.features){
    if(p&&(p.kind==='fs_road'||p.kind==='fs_trail'))next.push(p);
   }
   setSeasonal(next);
   target.setData(collection);
  }
  const local=localUrl
   ? getLocal(localUrl).then(collection=>{
      // Pilot files contain clipped copies of county records. Match both keys
      // so a recycled agency ID alone cannot change a different road.
      if(state==='WA')for(const {properties:p} of collection.features){
       if(p?.kind==='county_private' && p.FULLNAME &&
          (disputed as Record<string,string>)[p.source_id]===p.FULLNAME){
        p.ownershipConflict=true;
        p.accessClass=1;
       }
      }
      publish(map.getSource(source) as GeoJSONSource|undefined,collection);
      return collection;
     })
   : Promise.resolve(empty);
  const refresh=async()=>{
   const token=++revision;
   try{
    const [manifest,localRecords]=await Promise.all([getManifest(root),local]);
    if(canceled||token!==revision)return;
    setSources(manifest.sources);
    const keys=visibleKeys(map,manifest,minZoom);
    const nextKey=keys.join(',');
    const target=map.getSource(source) as GeoJSONSource|undefined;
    if(!target)return;
    if(nextKey===currentKey)return;
    if(!keys.length){
     if(localUrl==='/montana-access/a620.geojson'){
      const overview=await getTile('/montana-access','a620-review');
      if(canceled||token!==revision)return;
      publish(target,{type:'FeatureCollection',features:[...overview,...localRecords.features]});
     }else publish(target,localRecords);
     currentKey=nextKey;
     setNotice(map.getZoom()<minZoom?'Zoom in to see more roads and trails.':'');
     return;
    }
    const shards=await Promise.all(keys.map(key=>getTile(root,key)));
    if(canceled||token!==revision)return;
    const records=new Map<string,Road>();
    for(const shard of shards)for(const road of shard){
     const {kind,source_id}=road.properties??{};
     records.set(`${kind}:${source_id}:${road.properties?.part??0}`,road);
    }
    publish(target,{type:'FeatureCollection',features:[...records.values(),...localRecords.features]});
    currentKey=nextKey;
    setNotice('');
   }catch{
    if(!canceled&&token===revision)setNotice('Road layers could not be loaded. Pan or zoom to retry.');
   }
  };
  map.on('moveend',refresh);
  void refresh();
  return()=>{canceled=true;map.off('moveend',refresh);};
 },[map,state,source,enabled,localUrl,root,minZoom]);
 return {notice,sources,seasonal};
}
