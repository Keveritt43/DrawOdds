import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {gateWindow,recordLinks,reviewNote,gapLinks,landNote} from '../src/lib/roadChecks';
import sources from '../data/road-review-sources.json';

test('gate schedules handle winter boundaries and never authorize travel',()=>{
 for(const day of ['2026-12-01','2027-01-01','2027-04-30'])
  assert.match(gateWindow('December 1 - April 30',day),/within/);
 assert.match(gateWindow('December 1 - April 30','2027-05-01'),/outside/);
 assert.match(gateWindow('October 1 - November 30','2027-01-01'),/outside/);
 assert.equal(gateWindow('August 16 - Easter weekend','2027-03-01'),'');
 assert.equal(gateWindow('Other','2027-01-01'),'');
 assert.equal(recordLinks('bad/1|fs_access/x|constructor/1').length,0);
});

test('gate and gap markers preserve source IDs and separate evidence from road access',()=>{
 let gates=0,gaps=0;
 for(const state of 'id mt wa az co nm or ut nv wy'.split(' ')){
  for(const kind of ['gates','gaps']){
   const data=JSON.parse(readFileSync('public/road-facilities/'+state+'-'+kind+'.geojson','utf8'));
   assert.ok(data.features.length);
   for(const f of data.features){
    assert.equal(f.geometry.type,'Point');
    const p=f.properties;
    assert.equal(p.accessClass,undefined);
    const note=reviewNote(p,'2026-12-28');
    assert.ok(note);
    if(kind==='gates'){
     gates++;
     assert.ok(new URL(note.url).protocol==='https:');
     assert.ok(!note.url.includes('outFields=*'));
    }else{
     gaps++;
     assert.ok(p.meters>=20&&p.meters<=300);
     if(p.agencyRecords)assert.equal(recordLinks(p.agencyRecords).length,p.agencyRecords.split('|').length);
     if(p.blmClosed)assert.match(note.lines.join(' '),/outside BLM or unknown/);
     if(p.forestAdmin)assert.match(note.lines.join(' '),/administrative use/);
     assert.equal(p.rights,!!p.records);
     if(p.rights)assert.equal(recordLinks(p.records).length,p.records.split('|').length);
    }
   }
  }
  const coverage=JSON.parse(readFileSync('public/road-facilities/'+state+'-coverage.json','utf8'));
  assert.equal(coverage.state,state.toUpperCase());
  assert.ok(coverage.unit.length>0);
  for(const key of ['sampled_miles','public_match','private_match','unknown','conflict']){
   const sum=coverage.county.reduce((total:number,r:Record<string,number>)=>total+r[key],0);
   assert.ok(Math.abs(sum-coverage.total[key])<.01);
  }
 }
 assert.equal(gates,1410);
 assert.equal(gaps,1827);
});

test('new county sources are private classifications only',()=>{
 let total=0;
 for(const [k,s] of Object.entries(sources)){
  if(s.point)continue;
  const manifest=JSON.parse(readFileSync('public/access-road-tiles/'+s.state.toLowerCase()+'/index.json','utf8'));
  assert.equal(manifest.sources[k],s.url);
  assert.ok(manifest.counts[k]>0);
  total+=manifest.counts[k];
 }
 assert.equal(total,9049);
});

test('nearby private mapping codes and named private roads get distinct warnings',()=>{
 const gap={kind:'gap',county:'Lake',meters:'85',private:'true',privateNames:'Lake Lane'};
 const lines=reviewNote(gap,'')?.lines.join(' ');
 assert.match(lines??'',/Confirm permission.*Lake Lane/);
 assert.match(reviewNote({...gap,censusOnly:'true'},'')?.lines.join(' ')??'',/Census private code/);
});

test('all Idaho and Montana gaps are review points with separate near-public and other layers',()=>{
 for(const [state,near,total] of [['id',329,870],['mt',144,234]] as const){
  const markers=(kind:string)=>JSON.parse(readFileSync('public/road-facilities/'+state+'-'+kind+'.geojson','utf8')).features;
  const priority=markers('gaps'),other=markers('other-gaps');
  assert.equal(priority.length,near);
  const partial=[...priority,...other].filter(f=>f.properties.partial);
  assert.equal(partial.length,state==='mt'?2:27);
  for(const f of partial)assert.match(reviewNote(f.properties,'')?.lines.join(' ')??'',/through route is unconfirmed/);
  assert.equal(priority.length+other.length,total);
  const keys=new Set(priority.map((f:{geometry:unknown})=>JSON.stringify(f.geometry)));
  for(const f of other){
   assert.ok(!keys.has(JSON.stringify(f.geometry)));
   assert.equal(f.properties.otherGap,true);
   assert.equal(f.properties.accessClass,undefined);
   assert.doesNotMatch(reviewNote(f.properties,'')?.lines.join(' ')??'',/near public land/);
  }
  if(state==='mt'){
   const conflict=priority.find((f:{properties:Record<string,string>})=>f.properties.travelConflict);
   assert.match(reviewNote(conflict.properties,'')?.lines.join(' ')??'',/motorized closure/);
  }
 }
});

test('Montana field reports have dates and source links and never grant travel',()=>{
 const data=JSON.parse(readFileSync('public/road-facilities/mt-observations.geojson','utf8'));
 assert.equal(data.features.length,6943);
 for(const f of data.features){
  const p=f.properties;
  assert.equal(p.accessClass,undefined);
  assert.equal(f.geometry.type,'Point');
  assert.ok(Number(p.year)>=2005 && Number(p.year)<=2025);
  const note=reviewNote(p,'2026-12-29');
  assert.ok(note?.title.includes(p.year));
  assert.match(note?.lines.join(' ')??'',/may have changed/);
  assert.equal(new URL(note?.url??'').searchParams.get('objectIds'),p.source_id);
 }
});

test('surface status never becomes road ownership or vehicle permission',()=>{
 assert.match(landNote({landCodes:'PVT|USFS'}),/private or unknown, Forest Service/);
 assert.match(landNote({landCodes:'NO_MATCH'}),/no matching land record/);
 assert.equal(gapLinks({landSource:'ID',landIds:'1&x'}).length,0);
 assert.equal(landNote({}),'');
 for(const [state,owners,near,privateLand,privateRoad,unknown] of [
  ['ID',80,52,755,29,0], ['MT',19,15,198,53,0]
 ] as const){
  const rows=(suffix:string)=>JSON.parse(readFileSync('public/road-facilities/'+state.toLowerCase()+'-'+suffix+'.geojson','utf8'))
   .features.map((f:{properties:Record<string,string>})=>f.properties) as Record<string,string>[];
  const priority=rows('gaps'),all=priority.concat(rows('other-gaps'));
  assert.equal(all.filter(p=>p.roadOwner).length,owners);
  assert.equal(priority.filter(p=>p.roadOwner).length,near);
  assert.equal(all.filter(p=>p.privateLand).length,privateLand);
  assert.equal(all.filter(p=>p.private).length,privateRoad);
  assert.equal(all.filter(p=>p.landCodes==='NO_MATCH').length,unknown);
  assert.ok(all.some(p=>p.roadOwner&&p.private));
  for(const p of all){
   const note=reviewNote(p,'')!.lines.join(' ');
   assert.ok(p.landSource===state||state==='ID'&&p.landSource==='BLM');
   assert.equal(p.accessClass,undefined);
   assert.equal(!!p.privateLand,p.landCodes.split('|').includes(state==='ID'?'PRIVATE':'PVT'));
   assert.ok(note.includes(landNote(p)));
   assert.equal(note.includes('Road owner on a matching map line'),!!(p.roadOwner||p.checkOwner));
   assert.equal(note.includes('ownership across the gap remains unconfirmed'),!(p.roadOwner||p.checkOwner));
   const links=gapLinks(p);
   if(p.roadOwner)assert.ok(links.some(l=>/road ownership|highway inventory|Montana State Library/.test(l.title)));
   if(p.landIds){
    const link=links.find(l=>l.title.endsWith('nearby land'))!;
    const url=new URL(link.url);
    assert.equal(url.hostname,p.landSource==='ID'?'gis1.idl.idaho.gov':'gis.blm.gov');
    assert.equal(url.searchParams.get('objectIds'),p.landIds);
   }
  }
 }
});

test('crossings identify a point, carry a federal reference and leave approach roads alone',()=>{
 for(const [state,privateCount,publicCount] of [['id',937,1145],['mt',1549,1330]] as const){
  const rows=JSON.parse(readFileSync('public/road-facilities/'+state+'-crossings.geojson','utf8')).features;
  const ids=new Set();
  let restricted=0;
  for(const f of rows){
   const p=f.properties;
   assert.equal(f.geometry.type,'Point');
   assert.equal(p.accessClass,undefined);
   assert.equal(ids.has(p.crossing),false);
   ids.add(p.crossing);
   const note=reviewNote(p,'')!;
   assert.equal(new URL(note.url).searchParams.get('crossingid'),p.crossing);
   if(p.classification==='Private'){
    restricted++;
    assert.match(note.lines.join(' '),/permission/);
   }else assert.match(note.lines.join(' '),/only to this crossing/);
  }
  assert.equal(restricted,privateCount);
  assert.equal(rows.length-restricted,publicCount);
 }
});

function forestWhere(measures:string,guid:string){
 const [,route,begin,end]=measures.split('|').find(v=>v.startsWith(guid+'/'))!.split('/');
 const range=(x:string)=>(+x-.0001).toFixed(4)+' AND '+(+x+.0001).toFixed(4);
 return "rte_cn='"+route+"' AND bmp BETWEEN "+range(begin)+" AND emp BETWEEN "+range(end);
}

test('Ashland gaps keep county jurisdiction separate from permission and use checked agency records',()=>{
 const features=JSON.parse(readFileSync('public/road-facilities/mt-gaps.geojson','utf8')).features;
 let county=0,near=0,closures=0,whole=0;
 for(const {properties:p,geometry} of features){
  if(!p.ashlandRecord)continue;
  const links=gapLinks(p,geometry.coordinates);
  assert.ok(links.some(l=>l.url.includes('EDW_MVUM')&&new URL(l.url).searchParams.get('where')===forestWhere(p.forestMeasures,p.ashlandRecord)));
  assert.ok(!links.some(l=>/EDW_(MVUM|RoadBasic)/.test(l.url)&&l.url.includes('objectIds=')));
  const note=reviewNote(p,'')!.lines.join(' ');
  assert.match(note,/county jurisdiction/);
  assert.ok(!p.roadOwner);
  if(p.countySpan)county++;else near++;
  if(p.dnrcRecord){
   closures++;
   assert.ok(links.some(l=>new URL(l.url).searchParams.get('where')==="GlobalID='"+p.dnrcRecord+"'"));
   assert.match(note,p.closureSpan?/motorized closure along the gap/:/motorized closure nearby/);
   if(p.closureSpan)whole++;
  }
 }
 assert.deepEqual([county,near,closures,whole],[13,2,14,3]);
});

test('full gap evidence keeps private designations, restrictions and missing evidence separate',()=>{
 for(const [st,matched,near,limited,privateCount] of [['id',233,148,64,0],['mt',114,90,12,10]] as const){
  const files=['gaps','other-gaps'].map(k=>JSON.parse(readFileSync('public/road-facilities/'+st+'-'+k+'.geojson','utf8')).features);
  const all=files.flat().map(f=>f.properties) as Record<string,string>[];
  assert.equal(all.filter(p=>p.spanMatch).length,matched);
  assert.equal(all.filter(p=>p.spanMatch&&!p.otherGap).length,near);
  assert.equal(all.filter(p=>p.privateSpan).length,privateCount);
  assert.equal(all.filter(p=>p.limitedSpan).length,limited);
  for(const p of all){
   const text=reviewNote(p,'')!.lines.join(' ');
   assert.equal(text.includes('A mapped line follows'),!!(p.spanMatch||p.recStraight));
   assert.equal(text.includes('No single line'),!p.roadReview&&!p.spanMatch&&!p.bend&&!p.recStraight&&!p.recBend);
   if(p.privateSpan||p.limitedSpan)assert.ok(p.spanMatch&&p.roadWarning);
   if(p.privateSpan){
    assert.match(text,/private jurisdiction/);
    assert.ok(gapLinks(p).some(r=>r.url.includes('gis.dnrc.mt.gov')&&r.url.includes('GlobalID')));
   }
   if(p.spanRefs)for(const ref of p.spanRefs.split('|')){
    const [layer,guid]=ref.split('/');
    const expected=['closed','usfs','trail'].includes(layer)?forestWhere(p.forestMeasures,guid):"GlobalID='"+guid+"'";
    assert.ok(gapLinks(p).some(r=>new URL(r.url).searchParams.get('where')===expected));
   }
   assert.equal(p.accessClass,undefined);
  }
 }
});

test('Idaho road ends stay distinct from continuous ownership and driving permission',()=>{
 const points=['gaps','other-gaps'].flatMap(key=>JSON.parse(readFileSync('public/road-facilities/id-'+key+'.geojson','utf8')).features)
  .map(f=>f.properties) as Record<string,string>[];
 assert.equal(points.filter(p=>p.endOwners).length,573);
 assert.equal(points.filter(p=>p.endNames).length,540);
 assert.equal(points.filter(p=>p.joinedOwner).length,2);
 const example=points.find(p=>p.endNames==='Cementary Rd'&&p.county==='Gooding')!;
 assert.match(example.endOwners,/town highway agency/);
 assert.match(example.endOwners,/county highway agency/);
 assert.equal(example.roadOwner,undefined);
 assert.match(reviewNote(example,'')!.lines.join(' '),/across the gap remains unconfirmed/);
 for(const p of points){
  if(p.joinedOwner)assert.ok(p.roadOwner&&p.spanMatch);
  for(const key of ['joinedOwner','endOwnerIds','endNameIds']){
   if(p[key])assert.ok(gapLinks(p).some(ref=>new URL(ref.url).searchParams.get('objectIds')===p[key]));
  }
 }
 assert.equal(gapLinks({endNameIds:'1&x'}).length,0);
});

test('curved routes and county designations supply evidence without authorizing travel',()=>{
 const rows=['id','mt'].flatMap(st=>['gaps','other-gaps'].flatMap(k=>
  JSON.parse(readFileSync('public/road-facilities/'+st+'-'+k+'.geojson','utf8')).features
   .map((f:{properties:Record<string,string>})=>f.properties))) as Record<string,string>[];
 assert.equal(rows.filter(p=>p.approaches).length,286);
 assert.equal(rows.filter(p=>p.bend).length,33);
 assert.equal(rows.filter(p=>p.bend&&!p.otherGap).length,29);
 assert.equal(rows.filter(p=>p.adjoiningNote).length,4);
 assert.equal(rows.filter(p=>p.countyStatus).length,18);
 assert.equal(rows.filter(p=>p.countyPrivate).length,2);
 assert.equal(rows.filter(p=>p.bendPrivate).length,3);
 assert.equal(rows.filter(p=>p.bendLimit).length,7);
 for(const p of rows){
  const note=reviewNote(p,'')!.lines.join(' ');
  assert.equal(p.accessClass,undefined);
  if(p.bend){
   assert.ok(!p.spanMatch&&p.bendNote);
   assert.match(note,/curved route.*Through travel is unconfirmed/);
  }
  if(p.adjoiningNote)assert.ok(!p.spanMatch&&!p.bend);
  if(p.bendPrivate)assert.match(note,/private jurisdiction/);
  if(p.countyPrivate)assert.match(note,/Flathead County marks .* as private/);
  if(p.approaches)assert.match(note,/At the road ends only/);
  const links=gapLinks(p).map(r=>new URL(r.url));
  for(const ref of [p.routeRefs,p.approachRefs].filter(Boolean).join('|').split('|').filter(Boolean)){
   const [layer,id]=ref.split('/');
   if(/^\d+$/.test(id)){
    const expected:Record<string,string>={flathead:'maps.flathead.mt.gov',missoula:'gis.missoulacounty.us',idown:'gisp.itd.idaho.gov'};
    assert.ok(links.some(u=>u.hostname===expected[layer]&&u.searchParams.get('objectIds')===id));
   }else{
    const where=['mvum','trail','usfs','closed'].includes(layer)?forestWhere(p.forestMeasures,id):"GlobalID='"+id+"'";
    assert.ok(links.some(u=>u.searchParams.get('where')===where),ref);
   }
  }
 }
 assert.equal(gapLinks({routeRefs:'flathead/7&x|idown/2/add|constructor/1'}).length,0);
 const guid='{12345678-abcd-abcd-abcd-123456789012}';
 assert.equal(gapLinks({approachRefs:'mvum/'+guid,forestMeasures:guid+"/1' OR 1=1/0/1"}).length,0);
});
