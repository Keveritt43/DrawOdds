import {test} from 'node:test';
import assert from 'node:assert/strict';
import {goldCreekClosure,kittitasQuery,ownershipWarning,mvumRoadQuery,highwayQuery} from '../src/lib/roadReview';
import pairs from '../data/mt-road-overlaps.json';

test('reviewed Montana warnings need both snapshot and route identity',()=>{
 assert.equal(Object.keys(pairs).length,21);
 for(const [key,[route,name]] of Object.entries(pairs)){
  const [kind,source_id]=key.split(':');
  const fields=kind==='fs_road'?{id:route,name}:{ROUTE_ID:route,ROUTE_NAME:name};
  const p={kind,source_id,...fields};
  assert.match(ownershipWarning('MT',p),/private ownership/);
  assert.equal(ownershipWarning('ID',p),'');
  assert.equal(ownershipWarning('MT',{...p,id:'OTHER'}),'');
  assert.equal(ownershipWarning('MT',{...p,source_id:'none'}),'');
 }
});
test('MVUM links use the tapped area and route rather than rotated object IDs',()=>{
 const point={lng:-110.33,lat:46.96};
 const p={id:'265',kind:'fs_road',source_id:'21166654'};
 const q=mvumRoadQuery(p,point)!;
 assert.equal(q.get('where'),"id = '265'");
 assert.equal(q.get('geometry'),'-110.335000,46.955000,-110.325000,46.965000');
 assert.ok(!q.has('objectIds'));
 assert.equal(mvumRoadQuery({...p,kind:'mt_private'},point),null);
 assert.equal(mvumRoadQuery({...p,id:''},point),null);
 assert.equal(mvumRoadQuery({...p,id:"A'1"},point)?.get('where'),"id = 'A''1'");
});

test('Idaho notes follow identity across pilot and regional road records',()=>{
 const p={kind:'fs_road',id:'70035',name:'KEYSTONE GULCH'};
 for(const source_id of ['21171182','20869608']){
  assert.match(ownershipWarning('ID',{...p,source_id}),/driveway/);
 }
 assert.equal(ownershipWarning('ID',{...p,name:'OTHER'}),'');
 const local={kind:'itd_road',RouteID:'26005AOH000',LRI_Jurisdiction_Primary:840};
 assert.match(ownershipWarning('ID',local),/N Plano Ln/);
 assert.equal(ownershipWarning('ID',{...local,LRI_Jurisdiction_Primary:70}),'');
 const highway={kind:'itd_highway',RouteId:'02070AUS020',source_id:'40472'};
 assert.equal(highwayQuery(highway)?.get('where'),"RouteId = '02070AUS020'");
 assert.equal(highwayQuery({...highway,RouteId:"'"}),null);
});
test('Washington local records and Gold Creek order are scoped to the road and date',()=>{
 const county={kind:'wsdot',source_id:'21865',RoadName:'Sneider-Barks Rd'};
 assert.match(ownershipWarning('WA',county),/Skamania/);
 assert.equal(ownershipWarning('WA',{...county,RoadName:'Other'}),'');
 assert.equal(kittitasQuery({FULLNAME:"O'NEIL RD"})?.get('where'),"FULLNAME = 'O''NEIL RD'");
 const p={kind:'fs_road',name:'GOLD CREEK POND RD',id:'4832142',source_id:'21096859'};
 const first=new Date('2026-12-01T08:00:00Z');
 assert.equal(goldCreekClosure('WA',p,new Date(first.getTime()-1)),null);
 assert.equal(goldCreekClosure('WA',p,first),'approach');
 assert.equal(goldCreekClosure('WA',{...p,source_id:'21096922'},first),'area');
 assert.equal(goldCreekClosure('WA',p,new Date('2027-04-01T06:59:59Z')),'approach');
 assert.equal(goldCreekClosure('WA',p,new Date('2027-04-01T07:00:00Z')),null);
 assert.equal(goldCreekClosure('WA',p,new Date('2027-12-20T12:00:00Z')),null);
 assert.equal(goldCreekClosure('ID',p,first),null);
});
