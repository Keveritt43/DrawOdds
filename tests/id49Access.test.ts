import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import meta from '../data/id49-access-meta.json';

test('Unit 49 access snapshot matches its source audit and preserves restrictions',()=>{
 const raw=readFileSync('public/idaho-access/49.geojson');
 assert.equal(createHash('sha256').update(raw).digest('hex'),meta.sha256);
 const data=JSON.parse(raw.toString('utf8')) as {type:string;features:{geometry:{type:string};properties:Record<string,unknown>}[]};
 assert.equal(data.type,'FeatureCollection');
 for(const [kind,count] of Object.entries(meta.counts)){
  const rows=data.features.filter(f=>f.properties.kind===kind);
  assert.equal(rows.length,count.in_unit,kind);
  assert.ok(count.source_bbox>=count.in_unit,kind);
  assert.equal(new Set(rows.map(f=>f.properties.source_id)).size,rows.length,kind);
 }
 assert.ok(data.features.some(f=>f.properties.kind==='easement_line'&&typeof f.properties.RESTRICTIONS==='string'));
 assert.ok(data.features.some(f=>f.properties.kind==='fs_trail'&&f.properties.seasonal==='seasonal'&&typeof f.properties.motorcycle_datesopen==='string'));
 assert.ok(data.features.some(f=>f.properties.kind==='blm'&&f.properties.PLAN_OHV_ROUTE_DSGNTN==='CLOSED'));
 assert.ok(data.features.some(f=>f.properties.kind==='blm'&&f.properties.PLAN_OHV_ROUTE_DSGNTN==='UNKNOWN'));
 const county=data.features.filter(f=>f.properties.kind==='county_road');
 assert.ok(county.length>0);
 assert.ok(county.every(f=>!['Private Road','Private Driveway'].includes(String(f.properties.local_roadclass))));
 assert.ok(county.every(f=>[1,2,3,4,5,6,7,8].includes(Number(f.properties.maintby))||f.properties.local_roadclass==='Private Road with Public Access'));
 const privateRoads=data.features.filter(f=>f.properties.kind==='county_private');
 assert.ok(privateRoads.length>0);
 assert.ok(privateRoads.every(f=>['Private Road','Private Driveway'].includes(String(f.properties.local_roadclass))));
 assert.ok(data.features.filter(f=>f.properties.kind==='access_yes').every(f=>f.properties.ACTIVE==='Y'));
 for(const kind of ['itd_road','usgs_road','usgs_trail']) assert.ok(data.features.some(f=>f.properties.kind===kind),kind);
 for(const kind of ['blm_public_road','blm_limited_road']) assert.ok(data.features.some(f=>f.properties.kind===kind&&String(f.properties.PLAN_ASSET_CLASS).includes('ROAD')),kind);
 const forestTrails=data.features.filter(f=>f.properties.kind==='fs_trail');
 assert.ok(forestTrails.some(f=>f.properties.passengervehicle==='open'||f.properties.highclearancevehicle==='open'));
 assert.ok(forestTrails.some(f=>f.properties.motorcycle==='open'&&!f.properties.passengervehicle&&!f.properties.highclearancevehicle));
 const chicken=data.features.find(f=>f.properties.kind==='blm'&&f.properties.source_id==='316431');
 assert.equal(chicken?.properties.ROUTE_PRMRY_NM,'Chicken Creek');
 assert.equal(chicken?.properties.OBSRVE_ROUTE_USE_CLASS,'NON-MECHANIZED');
 assert.equal(chicken?.properties.PLAN_OHV_ROUTE_DSGNTN,'UNKNOWN');
});
