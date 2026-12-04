import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

for (const unit of ['36','48','50','54']) test(`Idaho Unit ${unit} access snapshot retains source records`,()=>{
 const meta=JSON.parse(readFileSync(`data/id${unit}-access-meta.json`,'utf8'));
 const raw=readFileSync(`public/idaho-access/${unit}.geojson`);
 assert.equal(createHash('sha256').update(raw).digest('hex'),meta.sha256);
 const data=JSON.parse(raw.toString());
 assert.equal(data.type,'FeatureCollection');
 for(const [kind,count] of Object.entries(meta.counts) as [string,{source_bbox:number;in_unit:number}][]){
  const features=data.features.filter((f:{properties:{kind:string}})=>f.properties.kind===kind);
  assert.equal(features.length,count.in_unit,kind);
  assert.ok(count.source_bbox>=count.in_unit,kind);
  assert.equal(new Set(features.map((f:{properties:{source_id:string}})=>f.properties.source_id)).size,features.length,kind);
 }
 for(const kind of ['fs_road','blm','itd_road','usgs_road']) assert.ok(data.features.some((f:{properties:{kind:string}})=>f.properties.kind===kind),kind);
 assert.ok(data.features.filter((f:{properties:{kind:string}})=>f.properties.kind==='access_yes').every((f:{properties:{ACTIVE:string}})=>f.properties.ACTIVE==='Y'));
});
