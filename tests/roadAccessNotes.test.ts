import assert from 'node:assert/strict';
import {test} from 'node:test';
import {privateRoadNote,hpmsNote,accessOverlaps,itdQuery,owyheeInventory,owyheeUnits,blockManagementNote,districtNote,timberNote,vehicleNote} from '../src/lib/roadAccessNotes';

test('Idaho district names and unknown inventory status stay separate',()=>{
 const p={kind:'itd_road',LRI_Jurisdiction_Primary:1460};
 assert.match(districtNote(p),/White Bird HD.*unconfirmed/);
 assert.match(districtNote({...p,IsLRI:1}),/White Bird HD.*Idaho local/);
 assert.equal(districtNote({...p,kind:'usgs_road'}),'');
});
test('timber guidance requires a matching property document and year',()=>{
 const url='https://fwp.mt.gov/binaries/content/assets/fwp/gisresources/hunting/hunteraccess/blockman/region1/maps/';
 const p={BMANAME:'Green Diamond',PDFMAP:url+'103_greendiamond_2026.pdf'};
 assert.match(timberNote(p),/open gate/);
 assert.equal(timberNote({...p,PDFMAP:p.PDFMAP.replace('2026','2027')}),'');
 assert.match(timberNote({...p,PDFMAP:url+'100_sppmt_north_2026.pdf'}),/written permission/);
 assert.match(vehicleNote({kind:'blm_public_road',PLAN_ALLOW_MODE_TRNSPRT:'UNK'}),/unconfirmed/);
});

test('Montana permission notices use local end dates and do not imply open seasons',()=>{
 const point={kind:'bma_point',PTYPE:1,ENDDATE:'1/1/2027'};
 assert.match(blockManagementNote(point,new Date('2027-01-02T06:59:59Z')),/Type 1 .*Check season/);
 assert.match(blockManagementNote(point,new Date('2027-01-02T07:00:00Z')),/record ended/);
 assert.match(blockManagementNote({...point,PTYPE:'2',ENDDATE:null}),/Type 2 .*Get permission/);
 assert.doesNotMatch(blockManagementNote({...point,ENDDATE:'2/30/2026'}),/ended/);
 assert.equal(blockManagementNote({kind:'fs_road'}),'');
});

test('ITD inventory links follow the route and district across object ID changes',()=>{
 const q=itdQuery('00355AOH000',370);
 assert.equal(q?.get('where'),"RouteID='00355AOH000' AND LRI_Jurisdiction_Primary=370");
 assert.equal(q?.has('objectIds'),false);
 assert.equal(itdQuery('00355AOH000',0)?.get('where'),"RouteID='00355AOH000'");
 assert.equal(itdQuery("not'a route",370),null);
 assert.equal(owyheeInventory({kind:'itd_road',LRI_Jurisdiction_Primary:370}),true);
 assert.equal(owyheeInventory({kind:'itd_road',LRI_Jurisdiction_Primary:400}),false);
 assert.deepEqual(owyheeUnits,['40','41','42']);
});

test('ITD surface and improvement codes describe the inventory independently of permission',()=>{
 const p={kind:'itd_road',IsLRI:1,RoadStatus:0,SurfaceType:5};
 assert.match(districtNote(p),/Gravel · Unimproved/);
 assert.match(districtNote({...p,RoadStatus:1,SurfaceType:4}),/Hot-mix asphalt · Improved/);
 assert.doesNotMatch(districtNote({...p,RoadStatus:null,SurfaceType:null}),/Earth|Improved|Unimproved/);
 const special={...p,RouteID:'22081AOH000',itdName:'Private Dr',LRI_Jurisdiction_Primary:90};
 assert.match(districtNote(special),/county ownership/);
 assert.doesNotMatch(districtNote({...special,RouteID:'other'}),/county ownership/);
});

test('Local agency connectors explain only matched ITD evidence',()=>{
 const p={kind:'itd_hpms',Ownership:25,FunctionalClass:5,FacilityType:2,RouteID:'04620AOH000'};
 assert.match(districtNote(p),/two-way major collector.*04620AOH000/);
 assert.match(districtNote({...p,FunctionalClass:4}),/two-way arterial/);
 for(const changed of [{FunctionalClass:7},{FacilityType:1},{Ownership:26},{kind:'usgs_road'}])
  assert.equal(districtNote({...p,...changed}),'');
});

test('Access context keeps overlapping records separate from road status',()=>{
 const road={kind:'itd_road',source_id:'9'};
 const tract={kind:'mt_trust',source_id:'9',DocNo:null};
 const easement={kind:'fs_access',source_id:9,RECORDING_NUMBER:'134-607'};
 const rows=accessOverlaps(road,[road,tract,easement,{...easement,source_id:'9'}, {kind:'toString',source_id:1}]);
 assert.equal(rows.length,2);
 assert.equal(rows[0].reference,'');
 assert.equal(rows[1].reference,'134-607');
 assert.equal(accessOverlaps(tract,[tract]).length,0);
 assert.equal(accessOverlaps(road,[{kind:'easement_line',source_id:7,RECORDING_NUMBER:'Unknown'}])[0].reference,'');
});

test('state-reported road notes distinguish agency and travel direction',()=>{
 assert.match(hpmsNote({kind:'hpms_state',agency:1,facility:1}),/State highway agency · one-way/);
 assert.match(hpmsNote({kind:'hpms_local',agency:2,facility:2}),/County highway agency · two-way/);
 assert.equal(hpmsNote({kind:'hpms_local',agency:2,facility:4}),'');
 assert.equal(hpmsNote({kind:'other',agency:1,facility:1}),'');
});

test('a public line does not conceal a private road record at the same tap',()=>{
 const road={kind:'hpms_local',accessClass:0,source_id:'1'};
 const other={kind:'elbert',accessClass:2,countySource:'Elbert County',source_id:'2'};
 const rows=accessOverlaps(road,[road,other,other]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].note,'Elbert County');
 assert.equal(rows[0].title,'Listed private road');
 assert.deepEqual(accessOverlaps(other,[other]),[]);
});

test('private road notes distinguish classification and ownership',()=>{
 assert.match(privateRoadNote({kind:'boundary_private'}),/Boundary County.*private.*permission/);
 assert.match(privateRoadNote({kind:'msdi_private'}),/Montana State Library.*private.*permission/);
 assert.match(privateRoadNote({kind:'mt_private'}),/private road ownership/);
 assert.equal(privateRoadNote({kind:'mt_local'}),'');
});

test('Idaho supplemental agency evidence identifies its actual basis',()=>{
 assert.match(districtNote({kind:'achd_pave'}),/Highway District.*open highway/);
 assert.match(districtNote({kind:'itd_extra',RouteID:'42',Ownership:25,FacilityType:2,FunctionalClass:6}),/minor collector/);
 assert.equal(districtNote({kind:'itd_extra',Ownership:25,FacilityType:2}),'');
});
