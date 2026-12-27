import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mvumDateStatus,mvumVehicleStatus,idahoMonthDay} from '../src/lib/mvumSeason';
test('MVUM open dates include both ends, split seasons and the year boundary',()=>{
 assert.equal(mvumDateStatus('11/01-09/30',12,3),'open');
 assert.equal(mvumDateStatus('11/01-09/30',9,1),'open');
 assert.equal(mvumDateStatus('11/01-09/30',10,1),'closed');
 assert.equal(mvumDateStatus('05/16-09/30,11/01-11/30',10,1),'closed');
 assert.equal(mvumDateStatus('05/16-09/30,11/01-11/30',11,1),'open');
 assert.equal(mvumDateStatus('05/01-11/30',11,30),'open');
 assert.equal(mvumDateStatus('05/01-11/30',12,1),'closed');
 assert.equal(mvumDateStatus('05/01-11/30,invalid',12,1),'unknown');
 assert.equal(mvumDateStatus('02/30-03/01',3,1),'unknown');
});
test('mixed vehicle permissions and missing dates do not create false closures',()=>{
 const p={passengervehicle:'open',passengervehicle_datesopen:'05/01-09/30',highclearancevehicle:'open',highclearancevehicle_datesopen:'01/01-12/31'};
 assert.equal(mvumVehicleStatus(p,['passengervehicle','highclearancevehicle'],12,3),'open');
 assert.equal(mvumVehicleStatus({...p,highclearancevehicle_datesopen:''},['passengervehicle','highclearancevehicle'],12,3),'unknown');
 assert.equal(mvumVehicleStatus({...p,highclearancevehicle_datesopen:'05/01-09/30'},['passengervehicle','highclearancevehicle'],12,3),'closed');
 assert.deepEqual(idahoMonthDay(new Date('2026-12-04T05:00:00Z')),[12,3]);
});
import {readFileSync} from 'node:fs';
test('Unit 54 real road 72257 is open on December 3 and closed in October',()=>{
 const data=JSON.parse(readFileSync('public/idaho-access/54.geojson','utf8'));
 const road=data.features.find((f:{properties:{id?:string;kind:string}})=>f.properties.kind==='fs_road'&&f.properties.id==='72257');
 assert.ok(road);
 assert.equal(mvumVehicleStatus(road.properties,['passengervehicle','highclearancevehicle'],12,3),'open');
 assert.equal(mvumVehicleStatus(road.properties,['passengervehicle','highclearancevehicle'],10,15),'closed');
});

import {mvumWindowNote,localMonthDay} from '../src/lib/mvumSeason';
test('route popups keep passenger, high-clearance and smaller vehicle dates separate',()=>{
 const p={kind:'fs_road',passengervehicle:'open',passengervehicle_datesopen:'05/01-09/30',highclearancevehicle:'open',highclearancevehicle_datesopen:'01/01-12/31'};
 const note=mvumWindowNote(p,12,3);
 assert.match(note,/Passenger car · outside dates/);
 assert.match(note,/High clearance · within dates/);
 assert.match(mvumWindowNote({...p,passengervehicle:null},12,3),/Passenger car access is unconfirmed/);
 assert.match(mvumWindowNote({...p,passengervehicle_datesopen:null},12,3),/Passenger car · dates unconfirmed/);
 assert.match(mvumWindowNote({kind:'fs_trail',atv:'open',atv_datesopen:'07/01-10/31'},10,31),/ATV · within dates/);
 assert.equal(mvumWindowNote({...p,kind:'fs_basic'},12,3),'');
 assert.deepEqual(localMonthDay(new Date('2026-10-01T06:30:00Z'),'America/Los_Angeles'),[9,30]);
 assert.deepEqual(localMonthDay(new Date('2026-10-01T06:30:00Z'),'America/Denver'),[10,1]);
});
