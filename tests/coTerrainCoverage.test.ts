import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import land from '../data/co-land.json';
import grid from '../data/co-fire-grid.json';

test('Colorado terrain covers the reviewed GMUs with their own checked map assets',()=>{
 const units=Object.keys(land.units).sort();
 assert.deepEqual(Object.keys(grid).sort(),units);
 const records=grid as Record<string,{corners:number[][];pngSha256:string}>;
 for(const unit of units){
  const mask=`public/colorado-fire/${unit}.png`,fire=`public/colorado-visual/${unit}.png`,weather=`public/colorado-visual/${unit}.json`;
  assert.ok(existsSync(mask)&&existsSync(fire)&&existsSync(weather),`missing Colorado unit ${unit} map data`);
  assert.equal(createHash('sha256').update(readFileSync(mask)).digest('hex'),records[unit].pngSha256,`unit ${unit} mask changed`);
 }
 assert.ok(records['44'].corners.every(([lon,lat])=>lon > -109.2 && lon < -101.9 && lat > 36.9 && lat < 41.1));
});
