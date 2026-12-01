import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wyAreaBelongsToSpecies} from '../src/lib/wyMapSpecies';
test('Wyoming same-numbered hunt areas stay separate by species',()=>{
 const areas=['A1','D1','E1','E12','E1x'];
 assert.deepEqual(areas.filter(a=>wyAreaBelongsToSpecies(a,'E')),['E1','E12']);
 assert.deepEqual(areas.filter(a=>wyAreaBelongsToSpecies(a,'D')),['D1']);
 assert.deepEqual(areas.filter(a=>wyAreaBelongsToSpecies(a,'A')),['A1']);
});
