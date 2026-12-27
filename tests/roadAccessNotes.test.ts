import assert from 'node:assert/strict';
import {test} from 'node:test';
import {districtNote,timberNote,vehicleNote} from '../src/lib/roadAccessNotes';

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
