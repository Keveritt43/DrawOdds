import {test} from 'node:test';
import assert from 'node:assert/strict';
import signs from '../data/king-private-signs.json';

test('King County marks fixed signs as points without assigning road access',()=>{
 assert.ok(signs.length>0);
 assert.equal(new Set(signs.map(s=>s.id)).size,signs.length);
 for(const sign of signs){
  assert.match(sign.sign,/^PRIVATE (ROAD( \(PLACARD\))?|DRIVEWAY)$/);
  assert.ok(Number.isInteger(sign.id)&&sign.lng>-123&&sign.lng< -120&&sign.lat>46&&sign.lat<49);
  assert.ok(!('accessClass' in sign));
 }
});
