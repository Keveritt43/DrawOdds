import {test} from 'node:test';
import assert from 'node:assert/strict';
import {explorerGrid} from '../src/lib/explorerGrid';

test('same-number units use their own state data and missing Colorado data stays unknown',()=>{
 const idaho={'44':{name:'Idaho 44'}};const colorado={name:'Colorado 44'};
 assert.equal(explorerGrid('ID','44',idaho,colorado),idaho['44']);
 assert.equal(explorerGrid('CO','44',idaho,colorado),colorado);
 assert.equal(explorerGrid('CO','44',idaho,undefined),undefined);
});

test('Wyoming never falls back to another state’s same-numbered grid',()=>{
 const idaho={E1:{name:'Idaho'}};const wyoming={name:'Wyoming elk area 1'};
 assert.equal(explorerGrid('WY','E1',idaho,wyoming),wyoming);
 assert.equal(explorerGrid('WY','E1',idaho,undefined),undefined);
});

test('Montana never falls back to Idaho or Wyoming grid data',()=>{
 const idaho={'261':{name:'Idaho'}};const montana={name:'Montana 261'};
 assert.equal(explorerGrid('MT','261',idaho,montana),montana);
 assert.equal(explorerGrid('MT','261',idaho,undefined),undefined);
});

test('New Mexico never borrows another state’s terrain grid',()=>{
 const idaho={'1':{name:'Idaho'}};const nm={name:'New Mexico'};
 assert.equal(explorerGrid('NM','1',idaho,nm),nm);
 assert.equal(explorerGrid('NM','1',idaho,undefined),undefined);
});

test('Arizona never borrows another state’s terrain grid',()=>{
 const idaho={'1':{name:'Idaho'}};const arizona={name:'Arizona'};
 assert.equal(explorerGrid('AZ','1',idaho,arizona),arizona);
 assert.equal(explorerGrid('AZ','1',idaho,undefined),undefined);
});

for (const state of ['OR','NV','UT','WA'] as const) {
 test(`${state} never uses Idaho terrain when its own area is missing`,()=>{
  const idaho={'1':{name:'Idaho'}};
  assert.equal(explorerGrid(state,'1',idaho,undefined),undefined);
 });
}
