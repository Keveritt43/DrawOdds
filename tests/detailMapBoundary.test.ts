import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detailMapBoundary} from '../src/lib/detailMapBoundary';

test('Oregon wildlife units and deer hunt areas stay in their own boundary sets', () => {
 assert.equal(detailMapBoundary('OR','44','45'), true);
 assert.equal(detailMapBoundary('OR','44','NE-01'), false);
 assert.equal(detailMapBoundary('OR','NE-01','NE-02'), true);
 assert.equal(detailMapBoundary('OR','NE-01','44'), false);
});
test('Washington special areas do not pick up overlapping GMU outlines', () => {
 assert.equal(detailMapBoundary('WA','DA1','DA1'), true);
 assert.equal(detailMapBoundary('WA','DA1','101'), false);
 assert.equal(detailMapBoundary('WA','101','102'), true);
});
test('Utah overlapping hunt boundaries show only the selected boundary', () => {
 assert.equal(detailMapBoundary('UT','123','123'), true);
 assert.equal(detailMapBoundary('UT','123','124'), false);
 assert.equal(detailMapBoundary('ID','123','124'), true);
});
