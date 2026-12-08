import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {filterSet} from '../src/components/RoadConfidence';

const state=process.argv[2];
if(state!=='ID'&&state!=='MT'&&state!=='WA')throw new Error('Expected ID, MT or WA');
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
