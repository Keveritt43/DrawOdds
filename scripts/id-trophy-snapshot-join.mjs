// Turn the log lines printed by scripts/id-trophy-snapshot.ts into data/id/trophy-shadow-<date>.json.
//   node scripts/id-trophy-snapshot-join.mjs <saved Railway log text> data/id/trophy-shadow-YYYY-MM-DD.json
// Fails unless SNAPSHOT_META, SNAPSHOT_END and the advertised hunt count are all present.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [src, out] = process.argv.slice(2);
if (!src || !out) throw new Error('Usage: id-trophy-snapshot-join.mjs <log file> <output json>');
let meta = null, end = false, nrDraws = null;
const hunts = [], general = [], units = {};
for (const line of readFileSync(src, 'utf8').split('\n')) {
  const m = line.match(/ (SNAPSHOT_\w+)(?: (.*))?$/);
  if (!m) continue;
  const v = m[2] ? JSON.parse(m[2]) : null;
  if (m[1] === 'SNAPSHOT_META') meta = v;
  else if (m[1] === 'SNAPSHOT_HUNTS') hunts.push(...v);
  else if (m[1] === 'SNAPSHOT_GENERAL') general.push(...v);
  else if (m[1] === 'SNAPSHOT_UNITS') units[v.species] = v.units;
  else if (m[1] === 'SNAPSHOT_NRDRAW') nrDraws = v;
  else if (m[1] === 'SNAPSHOT_END') end = true;
}
if (!meta || !end || hunts.length !== meta.hunts || !nrDraws) throw new Error(`Incomplete log: meta ${!!meta}, end ${end}, hunts ${hunts.length}/${meta?.hunts}, draws ${!!nrDraws}`);
const compact = JSON.stringify(hunts);
writeFileSync(out, JSON.stringify({
  notice: `Read-only snapshot of the live Idaho controlled antlered/either-sex hunts, general-season rows, nonresident general tags and their latest tag draws, taken ${meta.taken} with scripts/id-trophy-snapshot.ts on production (same fields and read-time corrections as /api/export). Not a production plan.`,
  source: `scripts/id-trophy-snapshot.ts, Railway co-data-maintenance-temporary, ${meta.taken}`,
  compactSha256: createHash('sha256').update(compact).digest('hex'),
  hunts,
  unitHarvest5: { notice: '5-year antlered/either-sex harvest per unit, summed from general and controlled hunts; a multi-unit hunt is split evenly across its units. Deer includes whitetail.', bySpecies: units },
  general, nrDraws,
}, null, 1) + '\n');
console.log(`${out}: ${hunts.length} controlled, ${general.length} general, ${nrDraws.length} draws`);
