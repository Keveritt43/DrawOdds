import { test } from 'node:test';
import assert from 'node:assert/strict';
import table from '../data/id/trophy-v2-tiers.json';
import { idahoTableYearOk, idahoV2Tier } from '../src/lib/trophyHunt';

// IDFG posts controlled-hunt draw results in summer. After September 1 of the following year the
// table is a draw behind and must be rebuilt: docs/idaho-trophy-rebuild.md.
test('the Idaho controlled trophy table is not a draw year behind', () => {
  const due = new Date(Date.UTC(table.drawYear + 1, 8, 1));
  assert.ok(new Date() < due, `data/id/trophy-v2-tiers.json is built on the ${table.drawYear} draw and ${table.drawYear + 1} results are out. Rebuild it: docs/idaho-trophy-rebuild.md`);
});

test('next year’s draw keeps the table tier with a note; two years on, no table tier', () => {
  assert.equal(idahoTableYearOk(table.drawYear), true);
  assert.equal(idahoTableYearOk(table.drawYear + 1), true);
  assert.equal(idahoTableYearOk(table.drawYear + 2), false);
  assert.equal(idahoTableYearOk(table.drawYear - 1), false);
  const hunt = { state: 'ID', species: 'DEER', type: 'CONTROLLED', antlerClass: 'ANTLERED', units: ['54'], huntNumber: 1043, openDate: '2026-11-15', closeDate: '2026-11-30', tagSeasons: null, takeMethod: null };
  const now = idahoV2Tier({ ...hunt, oddsLastYear: table.drawYear })!;
  const next = idahoV2Tier({ ...hunt, oddsLastYear: table.drawYear + 1 })!;
  assert.equal(next.score, now.score);
  assert.doesNotMatch(now.reason, /not ranked yet/);
  assert.match(next.reason, new RegExp(`^Ranked on the ${table.drawYear} draw; the ${table.drawYear + 1} draw is not ranked yet\\. Ranks 1 of`));
  assert.equal(idahoV2Tier({ ...hunt, oddsLastYear: table.drawYear + 2 }), null);
});
