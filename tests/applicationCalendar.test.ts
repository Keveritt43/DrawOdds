import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applicationFile,budget,cents,planKey,readPlan} from '../src/lib/applicationCalendar';
const plan={id:'a',state:'ID',name:'Deer, elk',date:'2027-12-31',upfront:51,extra:null,submitted:false};
test('calendar dates, reminders, escaping and unique events for identical hunts',()=>{
 const file=applicationFile([plan,{...plan,id:'b'},{...plan,id:'c',submitted:true}]);
 assert.equal(file.match(/BEGIN:VEVENT/g)?.length,2);
 assert.match(file,/UID:plan-a@drawodds/);
 assert.match(file,/UID:plan-b@drawodds/);
 assert.ok(file.includes('Deer\\, elk'));
 assert.match(file,/DTEND;VALUE=DATE:20280101/);
 assert.match(file,/TRIGGER:-P3D/);
 const long=applicationFile([{...plan,name:'🌲'.repeat(60)}]);
 for(const line of long.split('\r\n'))assert.ok(Buffer.byteLength(line)<=75);
 assert.ok(long.replaceAll('\r\n ','').includes('🌲'.repeat(60)));
});
test('unknown costs, zero, cents, date validation and account separation',()=>{
 assert.equal(cents(''),null);
 assert.equal(cents('1.15'),115);
 assert.throws(()=>cents('-2'));
 assert.throws(()=>cents('1.005'));
 assert.deepEqual(budget([plan],'extra'),{total:null,missing:1});
 assert.deepEqual(budget([plan,{...plan,extra:0}],'extra'),{total:0,missing:1});
 assert.notEqual(planKey('null'),planKey(null));
 assert.notEqual(planKey('a'),planKey('b'));
 assert.throws(()=>readPlan(JSON.stringify([{...plan,date:'2027-02-29'}])));
 assert.throws(()=>readPlan(JSON.stringify([{...plan,name:'a\rBEGIN:VEVENT'}])));
 assert.deepEqual(readPlan(JSON.stringify([plan])),[plan]);
});
