import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gapPhoto,photoFilters,photoKeys} from '../src/lib/gapPhotos';
import {communityGapKeys} from '../src/lib/gapContext';
import {gapLinks,reviewNote} from '../src/lib/roadChecks';

const read=(file:string)=>JSON.parse(readFileSync('public/'+file,'utf8'));
const {rows,filters}=read('road-photos/records.json');

test('Photo filters partition the remaining unmatched locations exactly once',()=>{
  const keys:string[]=[];
  for(const state of ['id','mt']){
    const gaps=read('road-facilities/'+state+'-gaps.geojson').features;
    for(const {properties:p,geometry:g} of gaps){
      const key=p.reviewKey;
      const pending=!!p.roadReview&&p.roadReview!=='match'&&!communityGapKeys.includes(key);
      assert.equal(!!gapPhoto(key),pending,key);
      if(!pending)continue;
      keys.push(key);
      const row=rows.find((r:{key:string})=>r.key===key);
      assert.equal(row.county,p.county);
      assert.deepEqual(row.at,g.coordinates);
      assert.deepEqual(row.links,gapLinks(p,g.coordinates));
      assert.deepEqual(row.lines,reviewNote(p,'')!.lines.filter(Boolean));
      assert.ok(row.links.length&&row.links.every((l:{url:string})=>l.url.startsWith('https://')));
      const {note,kind,xy,year}=row;
      assert.deepEqual({note,kind,xy,year},gapPhoto(key));
    }
  }
  assert.deepEqual(filters,photoFilters);
  assert.equal(keys.length,149);
  assert.equal(rows.length,keys.length);
  assert.deepEqual(photoFilters.flatMap(f=>photoKeys(f.value)!).sort(),keys.sort());
  for(const state of ['ID','MT']){
    assert.deepEqual(photoFilters.map(f=>photoKeys(f.value)!.filter(k=>k.startsWith(state)).length),
      state==='ID'?[25,29,60]:[3,6,26]);
  }
  assert.equal(photoKeys('unresolved'),undefined);
  assert.equal(gapPhoto('__proto__'),undefined);
});

test('Each photo has an observation and a checked location, year and image',()=>{
  const years:Record<string,number>={};
  for(const r of rows){
    assert.match(r.key,/^(ID|MT)--\d+-\d+--\d+-\d+$/);
    assert.ok(r.note.length>20);
    assert.equal(r.xy.length,2);
    for(const [x,y] of r.xy)assert.ok(x>3&&x<97&&y>3&&y<97);
    assert.equal(Math.round(r.xy[0][0]+r.xy[1][0]),100);
    assert.equal(Math.round(r.xy[0][1]+r.xy[1][1]),100);
    assert.equal(r.year===2025,r.state==='MT');
    years[r.year]=(years[r.year]||0)+1;
    const data=readFileSync('public/road-photos/'+r.key+'.jpg');
    assert.ok(data.length>20000);
    assert.equal(data.readUInt16BE(0),0xffd8);
  }
  assert.deepEqual(years,{2021:1,2023:113,2025:35});
});
