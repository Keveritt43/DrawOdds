import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { adminFilter } from '../src/components/forestAdminRoads';
import { filterSet, roadClasses } from '../src/components/RoadConfidence';
import { mtRoadKinds, mtRoadLinks, mtRoadNote } from '../src/lib/mtRoadReview';
import type { StateCode } from '../src/lib/states';

const requireFromMapLibre = createRequire(require.resolve('maplibre-gl'));
const { featureFilter } = requireFromMapLibre('@maplibre/maplibre-gl-style-spec');
const root = 'public/access-road-tiles';
const states = readdirSync(root).map(name => name.toUpperCase() as StateCode);
const classify = (state: StateCode) => {
 const filters = filterSet(state).map(filter => featureFilter(filter));
 return (properties: Record<string, unknown>) =>
  filters.flatMap((filter, i) => filter.filter({ zoom: 12 }, { type: 2, properties }) ? [i] : []);
};

test('every road matches one access class at most, and each state has a filter per class', () => {
 for (const state of states) {
  const match = classify(state);
  assert.equal(filterSet(state).length, roadClasses.length, state);
  assert.deepEqual(match({ kind: 'usgs_highway' }), [0], state);
  assert.deepEqual(match({ kind: 'usgs_road' }), [1], state);
  assert.deepEqual(match({ kind: 'usgs_private' }), [2], state);
  assert.deepEqual(match({ kind: 'usgs_county' }), [3], state);
 }
});

test('county and state private listings stay separate from public vehicle access', () => {
 for (const [state,kind] of [['ID','boundary_private'],['MT','msdi_private']] as const) {
  const match=classify(state);
  assert.deepEqual(match({kind,accessClass:2}),[2]);
  assert.deepEqual(match({kind:'hpms_local',agency:2,facility:2,accessClass:0}),[0]);
 }
});

test('stored access classes agree with the map filters in every state', () => {
 for (const state of states) {
  const match = classify(state);
  const { tiles, counts } = JSON.parse(readFileSync(`${root}/${state.toLowerCase()}/index.json`, 'utf8'));
  for (const kind of ['usgs_highway', 'usgs_county', 'usgs_private', 'usgs_road'])
   assert.ok(counts[kind] > 500, `${state} ${kind}`);
  for (const key of tiles.filter((_: string, i: number) => i % 40 === 0)) {
   const roads = JSON.parse(gunzipSync(readFileSync(`${root}/${state.toLowerCase()}/${key}.json.gz`)).toString());
   for (const { properties } of roads) {
    if (properties.kind === 'usgs_trail') continue;
    if (properties.kind === 'fs_admin') {
     assert.ok(state==='ID'||state==='MT');
     assert.equal(properties.accessClass,-1);
     assert.equal(properties.openforuseto,'ADMIN');
     assert.equal(properties.route_status,'EX - EXISTING');
    }
    if (properties.kind === 'id_timber_road') assert.equal(properties.accessClass, properties.ACCESSSTAT === 'Open' ? 0 : -1);
    if (properties.kind === 'lincoln_old') {
     assert.equal(properties.STATUS,'OPEN');
     assert.match(properties.Rd_Petitio,/\d/);
    }
    if (['fs_access','mt_trust','id_legacy','id_timber_area'].includes(properties.kind)) assert.equal(properties.accessClass, -1);
    if (properties.kind === 'fs_basic') {
     assert.equal(properties.accessClass, 0);
     assert.ok(['ALL','PUBLIC'].includes(properties.openforuseto));
     assert.match(properties.oper_maint_level, /^[2345] - /);
     assert.equal(properties.route_status, 'EX - EXISTING');
    }
    if (properties.kind === 'lincoln') {
     assert.equal(properties.accessClass, properties.Ownership === 'Private' ? 2 : 0);
     assert.ok(!properties.Access);
    }
    if (properties.kind === 'beaverhead') assert.ok(['OPEN','ACTIVE'].includes(properties.STATUS));
    assert.deepEqual(match(properties), properties.accessClass < 0 ? [] : [properties.accessClass],
     `${state} ${properties.kind}:${properties.source_id}`);
   }
  }
 }
});

test('supplemental access follows the cross-check and fails closed on missing evidence', () => {
 for (const [state,kinds] of [
  ['ID',['achd_pave','itd_extra','ada_local','ada_private','bannock_public','bannock_private','bonner']],['WA',['wa_dnr_public','skamania','king','yakima','fs_basic']],['MT',['mt_local','flathead','missoula','lincoln','beaverhead','fs_basic','lincoln_old']],
 ] as const) {
  const match = classify(state);
  assert.deepEqual(match({kind:'fs_access',accessClass:-1}),[]);
  const {sources,counts} = JSON.parse(readFileSync(`${root}/${state.toLowerCase()}/index.json`,'utf8'));
  for(const kind of kinds){
   assert.ok(counts[kind] > 0, kind);
   assert.ok(sources[kind].startsWith('https://'),kind);
   assert.deepEqual(match({kind}),[1]);
   for(const accessClass of [0,1,2])assert.deepEqual(match({kind,accessClass}),[accessClass]);
  }
 }
});

test('a conflicting ownership annotation stays gray and small OHVs never become full-size routes', () => {
 for(const state of ['ID','WA','MT'] as const){
  const match=classify(state);
  assert.deepEqual(match({kind:'usgs_private',ownershipConflict:true}),[1]);
  assert.deepEqual(match({kind:'county_private',OWNEDBY:'PRIVATE',ownershipConflict:true}),[1]);
  assert.deepEqual(match({kind:'county_private',OWNEDBY:'PRIVATE'}),[2]);
  if(state==='WA')continue;
  const base={kind:'blm_public_road',PLAN_OHV_ROUTE_DSGNTN:'Open',PLAN_ACCESS_RSTRCT:'NONE',PLAN_SEASON_RSTRCT_CODE:'NO'};
  assert.deepEqual(match({...base,PLAN_ALLOW_MODE_TRNSPRT:'MTC_ATV_UTV_SHARED'}),[]);
  assert.deepEqual(match({...base,PLAN_ALLOW_MODE_TRNSPRT:'ALL_MOTO_VEH'}),[0]);
  assert.deepEqual(match({...base,PLAN_ALLOW_MODE_TRNSPRT:'TECH_VEH_SHARED'}),[0]);
  assert.deepEqual(match({...base,PLAN_ALLOW_MODE_TRNSPRT:'UNK'}),[1]);
  assert.deepEqual(match(base),[1]);
  assert.deepEqual(match({...base,kind:'id_blm_full',PLAN_ALLOW_MODE_TRNSPRT:'STRT_LGL_VEH'}),[0]);
 }
});

test('Silver Valley uses the signed Idaho BLM map and only reviewed vehicle paths', () => {
 const match = classify('ID');
 const kind = 'id_silver_valley';
 assert.deepEqual(match({kind, accessClass: 1}), [1]);
 assert.deepEqual(classify('MT')({kind, accessClass: 0}), [1]);
 const dir = root + '/id';
 const meta = JSON.parse(readFileSync(dir + '/index.json', 'utf8'));
 assert.match(meta.sources[kind], /^https:\/\/www\.blm\.gov\/.*Silver%20Valley.*signed\.pdf$/);
 const ids = new Set<string>();
 for (const key of ['-465_189', '-466_189', '-466_190']) {
  const rows = JSON.parse(gunzipSync(readFileSync(dir + '/' + key + '.json.gz')).toString());
  for (const {properties: p, geometry} of rows) {
   if (p.kind !== kind) continue;
   assert.deepEqual(match(p), [0]);
   assert.equal(p.accessClass, 0);
   assert.equal(geometry.type, 'LineString');
   for (const [lon,lat] of geometry.coordinates)
    assert.ok(lon > -116.55 && lon < -116 && lat > 47.3 && lat < 47.6);
   ids.add(p.source_id);
  }
 }
 assert.equal(ids.size, 40);
 assert.equal(ids.size, meta.counts[kind]);
 assert.ok(!ids.has('SV4-58'));
});

test('Forest Service administrative restrictions require explicit evidence',()=>{
 const feature=featureFilter(adminFilter);
 const matches=(properties:Record<string,unknown>)=>feature.filter({zoom:13},{type:2,properties});
 const p={kind:'fs_admin',accessClass:-1,openforuseto:'ADMIN',route_status:'EX - EXISTING'};
 assert.ok(matches(p));
 for(const openforuseto of [null,'','ALL','PUBLIC'])assert.ok(!matches({...p,openforuseto}));
 assert.ok(!matches({...p,kind:'fs_road'}));
 assert.ok(!matches({...p,accessClass:0}));
 assert.ok(!matches({...p,route_status:null}));
 for(const state of ['ID','MT'] as const)assert.deepEqual(classify(state)(p),[]);
});

test('public highway and local inventory share blue and exclude unverified local rows',()=>{
 for (const state of ['CO','WY','UT','OR','AZ','NM','NV'] as const) {
  const match=classify(state);
  for (const kind of ['hpms_state','hpms_local']) assert.deepEqual(match({kind,accessClass:0}),[0]);
  assert.deepEqual(match({kind:'hpms_local',accessClass:1}),[1]);
  const road={kind:'blm_public_road',PLAN_OHV_ROUTE_DSGNTN:'OPEN',PLAN_ACCESS_RSTRCT:'NONE',PLAN_SEASON_RSTRCT_CODE:'NO'};
  assert.deepEqual(match(road),[1]);
  assert.deepEqual(match({...road,PLAN_ALLOW_MODE_TRNSPRT:'MTC_ONLY'}),[]);
 }
});

test('Montana antelope 620 phone overview and regional road evidence agree', () => {
 const match=classify('MT');
 const load=(path:string)=>JSON.parse(gunzipSync(readFileSync(path)).toString()) as {properties:Record<string,unknown>}[];
 const records=new Map();
 const manifest=JSON.parse(readFileSync(root+'/mt/index.json','utf8'));
 for(const key of manifest.tiles){
  const [x,y]=key.split('_').map(Number);
  if(x < -437 || x > -429 || y < 189 || y > 193)continue;
  for(const r of load(root+'/mt/'+key+'.json.gz')){
   const p=r.properties;
   if(!mtRoadKinds.includes(String(p.kind)))continue;
   const id=p.kind+':'+p.source_id;
   if(records.has(id))assert.deepEqual(records.get(id),r);
   records.set(id,r);
  }
 }
 assert.equal(records.size,743);
 const counts:Record<string,number>={};
 for(const r of load('public/montana-access/a620-review.json.gz')){
  const p=r.properties;
  const id=p.kind+':'+p.source_id;
  assert.deepEqual(records.get(id),r);
  records.delete(id);
  const bucket=String(p.caution??p.kind);
  counts[bucket]=(counts[bucket]??0)+1;
  assert.deepEqual(match(p),[p.caution?1:0]);
  assert.ok(mtRoadNote(p));
  assert.match(manifest.sources[String(p.kind)],/^https:/);
  const links=mtRoadLinks(p);
  if(p.kind==='mt_refuge'){
   assert.match(links[0].url,/fws\.gov/);
   if(p.caution==='bridge')assert.match(mtRoadNote(p),/Duval Bridge/);
   if(p.caution==='seasonal')assert.match(mtRoadNote(p),/seasonal closure/);
  }else{
   assert.ok([2,4,68,69].includes(Number(p.agency)));
   assert.equal(links.length,2);
   assert.match(mtRoadNote(p),/Montana DOT/);
  }
 }
 assert.equal(records.size,0);
 assert.deepEqual(counts,{mt_county_hpms:428,mt_blm_hpms:235,mt_bor_hpms:22,mt_refuge:47,bridge:3,seasonal:3,impassable:5});
});
