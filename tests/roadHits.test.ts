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
 assert.equal(isRoadTap({getSource:()=>true,queryRenderedFeatures:()=>[{source:'units'}]} as unknown as RoadMap,[20,10]),false);
});
