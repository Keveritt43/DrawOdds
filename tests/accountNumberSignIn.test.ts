import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {newTestAccountSession, signInDestination, testAccountConfig, validatesAccountNumber} from '../src/lib/accountNumberSignIn';

const number = '0'.repeat(38)+'1';
const digest = createHash('sha256').update(number).digest('hex');
const now = Date.UTC(2026,11,8);
const configValue = (duration:number) => digest+','+new Date(now+duration).toISOString();

test('account-number sign-in requires a configured, unexpired verifier and accepts formatted digits',()=>{
 assert.equal(testAccountConfig('',now),null);
 assert.equal(testAccountConfig('abc,2027-01-01',now),null);
 assert.equal(testAccountConfig(configValue(0),now),null);
 const config=testAccountConfig(configValue(120_000),now)!;
 assert.equal(validatesAccountNumber(number,config),true);
 assert.equal(validatesAccountNumber(number.match(/.{1,4}/g)!.join('-'),config),true);
 assert.equal(validatesAccountNumber(number.slice(0,-1)+'9',config),false);
 assert.equal(validatesAccountNumber(number.replace(/^0/,'O'),config),false);
 assert.equal(validatesAccountNumber(null,config),false);
});

test('test sessions stop at the earlier of the account-number expiry and the fixed session age',()=>{
 const short=testAccountConfig(configValue(120_000),now)!;
 const long=testAccountConfig(configValue(86400_000),now)!;
 const session=newTestAccountSession(short,now);
 assert.equal(session.expires.valueOf(),now+120_000);
 assert.ok(session.sessionToken.startsWith(short.prefix));
 assert.notEqual(newTestAccountSession(short,now).sessionToken,session.sessionToken);
 assert.equal(newTestAccountSession(long,now).expires.valueOf(),now+12*60*60*1000);
});

test('sign-in destinations stay local and preserve map view parameters',()=>{
 const dest='/units/49?explore=1&remote=1#terrain-overlap';
 assert.equal(signInDestination(dest),dest);
 for(const value of ['https://example.org/','//example.org/','/\\example.org/','/folder/..//example.org','/\texample.org/']){
  assert.equal(signInDestination(value),'/account');
 }
});
