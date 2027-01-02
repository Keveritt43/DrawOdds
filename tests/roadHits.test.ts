import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Map as RoadMap} from 'maplibre-gl';
import {roadHits,isRoadTap} from '../src/lib/roadHits';
test('stale MapLibre symbol retries only the tapped road layers',()=>{
 const calls:string[][]=[];
 const m={
  queryRenderedFeatures:(_:unknown,opts:{layers:string[]})=>{
   calls.push(opts.layers);
   if(opts.layers.includes('cross'))throw Error("Out of bounds. Index requested n=0 can't be >= this._numberToString.length 0");
   return [{source:'roads'}];
  },
  getLayer:(id:string)=>({type:id==='cross'?'symbol':'line'}),
 } as unknown as RoadMap;
 assert.equal(roadHits(m,[3,4],['cross','vehicle'])[0].source,'roads');
 assert.deepEqual(calls,[['cross','vehicle'],['vehicle']]);
 assert.throws(()=>roadHits({queryRenderedFeatures(){throw Error('bad filter')}} as unknown as RoadMap,[1,1]),/bad filter/);
});

test('gates, gaps and Forest Service records take priority over a unit or zone panel',()=>{
 for(const source of ['road-check-gates','road-check-gaps','regional-forest-rights','regional-road-network']){
  const map={getSource:(id:string)=>id===source,queryRenderedFeatures:()=>[{source:'units'},{source}]} as unknown as RoadMap;
  assert.equal(isRoadTap(map,[20,10]),true);
 }
 assert.equal(isRoadTap({getSource:()=>true,getLayersOrder:()=>[],queryRenderedFeatures:()=>[{source:'units'}]} as unknown as RoadMap,[20,10]),false);
});

test('narrow roads have extra tap room without extending points or unrelated layers',()=>{
 const calls:unknown[]=[];
 const roads=['road-confidence-ID-0','road-confidence-ID-1'];
 const map={
  getSource:(id:string)=>id==='id49-access',
  getLayersOrder:()=>['units-line',...roads,'road-check-gaps'],
  queryRenderedFeatures:(xy:unknown[],opts?:{layers:string[]})=>{
   if(typeof xy[0]==='number')return [];
   calls.push([xy,opts?.layers]);
   return [{source:'id49-access',layer:{type:'line'}}];
  },
 } as unknown as RoadMap;
 assert.equal(roadHits(map,[60,80],[...roads,'road-check-gaps']).length,1);
 assert.equal(isRoadTap(map,[60,80]),true);
 assert.deepEqual(calls,Array(2).fill([[[57,77],[63,83]],roads]));
 assert.deepEqual(roadHits(map,[60,80],['road-check-gaps']),[]);
});

test('direct taps win over nearby roads, and Block Management polygons stay with the route',()=>{
 const layers=['mt620-bma-access','mt620-points','mt620-bma-area'];
 let type='circle',kind='bma_point';
 const map={queryRenderedFeatures:(xy:unknown[])=>[{properties:{kind},layer:{type:typeof xy[0]==='number'?type:'line'}}]} as unknown as RoadMap;
 const tapped=()=>roadHits(map,[30,40],layers).map(h=>h.layer.type);
 assert.deepEqual(tapped(),['circle']);
 type='line';
 assert.deepEqual(tapped(),['line']);
 type='fill';kind='bma_area';
 assert.deepEqual(tapped(),['line','fill']);
 for(kind of ['bma_closed','bma_restricted'])assert.deepEqual(tapped(),['fill']);
});

test('refuge warning wins over duplicate gray road inventories while respecting property rules',()=>{
 const layer={id:'road-confidence-MT-1',type:'line'};
 const unknown={layer,properties:{kind:'dnrc_road'}};
 const bridge={layer,properties:{kind:'mt_refuge',caution:'bridge'}};
 const closed={layer:{id:'mt620-bma-closed',type:'line'},properties:{kind:'bma_route'}};
 const hits=[unknown,bridge];
 const map={queryRenderedFeatures:()=>hits} as unknown as RoadMap;
 assert.deepEqual(roadHits(map,[8,4],[layer.id]),[bridge,unknown]);
 hits.unshift(closed);
 assert.deepEqual(roadHits(map,[8,4],[closed.layer.id,layer.id]),[closed,unknown,bridge]);
});
