import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import type {StateCode} from '../src/lib/states';
import {filterSet} from '../src/components/RoadConfidence';

const STATE_CODES:StateCode[]=['ID','MT','WA','CO','WY','UT','NM','OR','NV','AZ'];
const state=process.argv[2] as StateCode;
if(!STATE_CODES.includes(state))throw new Error('Expected one of '+STATE_CODES.join(', '));
const requireFromMapLibre=createRequire(require.resolve('maplibre-gl'));
const {featureFilter}=requireFromMapLibre('@maplibre/maplibre-gl-style-spec');
const filters=filterSet(state).map(expression=>featureFilter(expression));
const dir='out/state-road-sources/'+state;
for(const kind of readdirSync(dir)){
 const folder=dir+'/'+kind;
 if(!readdirSync(folder).includes('ready'))continue;
 let count=0;
 for(const name of readdirSync(folder).filter(name=>/^\d+\.json$/.test(name))){
  const path=folder+'/'+name;
  const features=JSON.parse(readFileSync(path,'utf8'));
  for(const feature of features){
   const {properties}=feature;
   properties.accessClass=filters.findIndex(filter=>filter.filter({zoom:12},{type:2,properties}));
  }
  count+=features.length;
  writeFileSync(path,JSON.stringify(features));
 }
 console.log(state,kind,count);
}
