import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { filterSet } from '../src/components/RoadConfidence';

// Use the same expression evaluator and eligibility rules as the map layers.
const requireFromMapLibre = createRequire(require.resolve('maplibre-gl'));
const { featureFilter } = requireFromMapLibre('@maplibre/maplibre-gl-style-spec');
const pilots = {
  id: ['idaho', ['36','48','49','50','54']],
  wa: ['washington', ['328','329','334','340']],
  mt: ['montana', ['a620']],
} as const;
mkdirSync('out/road-terrain', {recursive:true});
for (const code of Object.keys(pilots) as (keyof typeof pilots)[]) {
  const [folder, units] = pilots[code];
  const [publicFilter] = filterSet(code === 'id' ? 'ID' : code === 'wa' ? 'WA' : 'MT');
  const verified = featureFilter(publicFilter);
  for (const unit of units) {
    const path = `public/${folder}-access/${unit}.geojson`;
    const {features} = JSON.parse(readFileSync(path,'utf8')) as GeoJSON.FeatureCollection;
    const roadGeometry = features.flatMap(({geometry, properties}) =>
      geometry && verified.filter({zoom:12},{type:2,properties})
        ? [geometry] : []);
    if (!roadGeometry.length) throw new Error(`No verified roads in ${path}`);
    writeFileSync(`out/road-terrain/${code}-${unit}.json`,JSON.stringify(roadGeometry));
    const records = features.filter(({geometry,properties})=>geometry&&verified.filter({zoom:12},{type:2,properties}));
    writeFileSync(`out/road-terrain/${code}-${unit}.features`,JSON.stringify(records));
    console.log(code, unit, roadGeometry.length);
  }
}
