import assert from 'node:assert/strict';
import { test } from 'node:test';
import { idGeneralProjection } from '../src/lib/idGeneralProjection';
test('2027 projection uses the published tag quota and 95% of matching 2026 first-choice applicants', () => {
 const p = idGeneralProjection('ELK1', {year: 2026, applied: [442]})!;
 assert.equal(p.quota,193); assert.equal(p.odds, 193/(442*.95));
 assert.equal(idGeneralProjection('RD01',{year:2026,applied:[853]})?.quota,656);
 assert.equal(idGeneralProjection('RD02',{year:2026,applied:[85]})?.odds,1);
 for(const d of [null,{year:2025,applied:[2]},{year:2026,applied:[0]},{year:2026,applied:[-1]}]) assert.equal(idGeneralProjection('RD01',d),null);
 assert.equal(idGeneralProjection('NOPE',{year:2026,applied:[20]}),null);
});
