import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectedRoadDate,roadCalendarDay} from '../src/lib/roadDate';
import {mvumClosureLabel,idahoMonthDay,mvumVehicleStatus} from '../src/lib/mvumSeason';
import {goldCreekClosure} from '../src/lib/roadReview';

test('today follows the map time zone and selected dates survive DST',()=>{
 const now=new Date('2026-12-27T07:15:00Z');
 assert.equal(roadCalendarDay(now,'America/Boise'),'2026-12-27');
 assert.equal(roadCalendarDay(now,'America/Los_Angeles'),'2026-12-26');
 for(const value of ['2026-03-08','2026-11-01','2028-02-29']){
  for(const zone of ['America/Los_Angeles','America/Boise','America/Denver','America/Phoenix'])
   assert.equal(roadCalendarDay(selectedRoadDate(value,now),zone),value);
 }
 for(const value of ['','2026-02-29','invalid'])assert.equal(selectedRoadDate(value,now),now);
});
test('route 72257 planning dates and dated Gold Creek order',()=>{
 const p={passengervehicle:'open',passengervehicle_datesopen:'11/01-09/30'};
 const now=new Date('2026-12-27T19:00:00Z');
 for(const [date,status] of [['2026-09-30','open'],['2026-10-01','closed'],['2026-10-31','closed'],['2026-11-01','open'],['2026-12-03','open']]){
  assert.equal(mvumVehicleStatus(p,['passengervehicle'],...idahoMonthDay(selectedRoadDate(date,now))),status);
 }
 const gold={id:'4832142',name:'GOLD CREEK POND RD',source_id:'21096859',kind:'fs_road'};
 assert.equal(goldCreekClosure('WA',gold,selectedRoadDate('2027-03-31',now)),'approach');
 assert.equal(goldCreekClosure('WA',gold,selectedRoadDate('2027-04-01',now)),null);
});

test('closure headline follows the selected vehicle class and respects missing dates',()=>{
 const road={kind:'fs_road',passengervehicle:'open',passengervehicle_datesopen:'11/01-09/30'};
 assert.match(mvumClosureLabel(road,10,2),/Full-size vehicles.*10\/2/);
 assert.equal(mvumClosureLabel(road,12,3),'');
 assert.equal(mvumClosureLabel({...road,highclearancevehicle:'open'},10,2),'');
 assert.match(mvumClosureLabel({kind:'fs_trail',atv:'open',atv_datesopen:'04/01-07/31'},8,1),/ATVs/);
});
