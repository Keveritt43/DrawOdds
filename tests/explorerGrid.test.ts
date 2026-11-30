import {test} from 'node:test';
import assert from 'node:assert/strict';
import {explorerGrid} from '../src/lib/explorerGrid';

test('same-number units use their own state data and missing Colorado data stays unknown',()=>{
 const idaho={'44':{name:'Idaho 44'}};const colorado={name:'Colorado 44'};
 assert.equal(explorerGrid('ID','44',idaho,colorado),idaho['44']);
 assert.equal(explorerGrid('CO','44',idaho,colorado),colorado);
 assert.equal(explorerGrid('CO','44',idaho,undefined),undefined);
});
