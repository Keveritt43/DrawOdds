import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import meta from '../data/mt-a620-access-meta.json';

test('Montana antelope 620 access snapshot preserves FWP restrictions and source provenance',()=>{
 const raw=readFileSync('public/montana-access/a620.geojson');
 assert.equal(createHash('sha256').update(raw).digest('hex'),meta.sha256);
 const features=(JSON.parse(raw.toString()) as {features:{properties:Record<string,unknown>}[]}).features;
 for(const [kind,count] of Object.entries(meta.counts)){
  const rows=features.filter(f=>f.properties.kind===kind);
  assert.equal(rows.length,count.in_unit,kind);
  assert.equal(new Set(rows.map(f=>f.properties.source_id)).size,rows.length,kind);
 }
 const points=features.filter(f=>f.properties.kind==='bma_point');
 assert.ok(points.some(f=>f.properties.CLASS==='Parking Sign-in Box'));
 assert.ok(points.every(f=>f.properties.STATUS==='Active'&&String(f.properties.PDFMAP).startsWith('https://fwp.mt.gov/')));
 const routes=features.filter(f=>f.properties.kind==='bma_route');
 for(const klass of ['Access Road','Closed Road','Game Retrieval Road'])assert.ok(routes.some(f=>f.properties.CLASS===klass),klass);
 assert.ok(routes.some(f=>f.properties.BMANUM===22&&String(f.properties.PDFMAP).includes('22_little_big_warm_ranch_2026.pdf')));
 assert.ok(features.some(f=>f.properties.kind==='bma_restricted'&&f.properties.CLASS==='Safety Zone (No Trespassing, No Hunting)'));
 const roads=features.filter(f=>f.properties.kind==='mt_road');
 assert.ok(roads.length>0);
 assert.ok(roads.every(f=>f.properties.route_group==='unverified'||f.properties.route_group==='restricted'));
 assert.ok(roads.filter(f=>!f.properties.Access&&!f.properties.Ownership).every(f=>f.properties.route_group==='unverified'||f.properties.RoadClass==='Private'));
 const dnrc=features.filter(f=>f.properties.kind==='dnrc_road');
 assert.ok(dnrc.some(f=>f.properties.Status==='RESTRICTED CLASS A'&&f.properties.route_group==='restricted'));
 assert.ok(dnrc.some(f=>f.properties.Status==='RESIDENTIAL ACCESS'&&f.properties.route_group==='restricted'));
});
