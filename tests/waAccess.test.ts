import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
for(const unit of ['328','329','334','340'])test(`Washington ${unit} access snapshot matches source audit`,()=>{
 const raw=readFileSync(`public/washington-access/${unit}.geojson`);
 const meta=JSON.parse(readFileSync(`data/wa-access-${unit}-meta.json`,'utf8'));
 const data=JSON.parse(raw.toString());assert.equal(createHash('sha256').update(raw).digest('hex'),meta.sha256);
 assert.equal(data.type,'FeatureCollection');
 for(const [kind,count] of Object.entries(meta.counts) as [string,{source_bbox:number;in_unit:number;in_coverage:number}][]){
  const features=data.features.filter((f:{properties:{kind:string}})=>f.properties.kind===kind);
  assert.equal(features.length,count.in_coverage,kind);assert.ok(count.in_unit<=count.in_coverage,kind);assert.ok(count.in_coverage<=count.source_bbox,kind);
  assert.equal(features.filter((f:{properties:{intersects_unit:boolean}})=>f.properties.intersects_unit).length,count.in_unit,kind);
  assert.equal(new Set(features.map((f:{properties:{source_id:string}})=>f.properties.source_id)).size,features.length,kind);
 }
 assert.ok(data.features.some((f:{properties:{kind:string}})=>f.properties.kind==='dnr'));
 assert.ok(data.features.some((f:{properties:{kind:string}})=>f.properties.kind==='green_2022'));
 assert.equal(meta.coverageMilesBeyondUnit,10);
 assert.ok(data.features.some((f:{properties:{intersects_unit:boolean;kind:string}})=>f.properties.kind.startsWith('usgs_')&&!f.properties.intersects_unit));
 assert.equal(meta.greenDotDataLastEdited,'2022-05-05');
});
