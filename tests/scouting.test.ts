import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gpsFix,measure,parseScouts} from '../src/lib/scouting';

test('GPS altitude can be missing, zero or below sea level',()=>{
 const base={latitude:43,longitude:-114,accuracy:10};
 const a=gpsFix({...base,altitude:null}),b=gpsFix({...base,altitude:0}),c=gpsFix({...base,altitude:-10});
 assert.equal(a.accuracy,33);
 assert.equal(measure(a,b).change,null);
 assert.deepEqual(measure(b,c),{miles:0,change:-33});
 assert.equal(measure(c,b).change,33);
 assert.ok(Math.abs(measure(a,{...a,lat:44}).miles-69.093)<0.01);
});
test('invalid scouting stores fail closed without discarding a valid note',()=>{
 const p={lng:-113,lat:45,feet:null,name:'Glass',kind:'pin',id:'abcd',state:'ID',accuracy:null,zoom:11,note:'East ridge'};
 assert.deepEqual(parseScouts(null),[]);
 assert.deepEqual(parseScouts(JSON.stringify([p])),[p]);
 for(const bad of [[p,p],[p,{...p,id:'2',lat:91}],{},[null],[{...p,note:3}]])assert.throws(()=>parseScouts(JSON.stringify(bad)));
});
