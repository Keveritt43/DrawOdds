/** Rebuild state-specific general-hunt reference quantiles; no database access. */
const fs = require('node:fs');
const inputPath = process.argv[2];
if (!inputPath) throw Error('Provide the read-only Idaho/Washington summary snapshot as the first argument.');
const idaho = JSON.parse(fs.readFileSync(inputPath, 'utf8')).rows;
const inputs = [['ID',idaho], ['WA',idaho]];
const groups = {}, seen = new Set();
for (const [state, rows] of inputs) for (const r of rows) {
  if (r.state !== state || r.type !== 'GENERAL' || !['DEER','ELK'].includes(r.species) || r.privateOnly || r.youthOnly ||
      !Number.isFinite(r.hunters5) || r.hunters5 < 50 || !Number.isFinite(r.harvest5) || r.harvest5 < 0 || r.harvest5 > r.hunters5 ||
      !(r.harvestYears >= 3) || r.harvestYears > 5) continue;
  const key = state === 'ID' ? `${state}:${r.species}:${r.nrTag ? 'TAG' : 'SEASON:'+r.weapon}` : `${state}:${r.species}:${r.antlerClass}`;
  // The same Idaho unit/weapon harvest figures can be attached to multiple seasons and RD/WD tags.
  // Count an identical observation once within the reference group.
  const identity = state === 'ID' ? `${key}:${(r.units??[]).slice().sort().join(',')}:${r.hunters5}:${r.harvest5}` : `${key}:${r.id}`;
  if (seen.has(identity)) continue;
  seen.add(identity);
  (groups[key] ??= []).push(r.harvest5 / r.hunters5);
}
const result = {};
for (const [key, vals] of Object.entries(groups)) {
  vals.sort((a,b)=>a-b);
  if (vals.length < 20) continue;
  const q=p=>vals[Math.floor((vals.length-1)*p)];
  const [low, high, top]=[q(.25),q(.75),q(.90)];
  if (!(low > 0 && high > low && top > high)) continue;
  result[key] = { count:vals.length, low, high, top };
}
fs.writeFileSync('data/general-success-benchmarks.json',JSON.stringify({sources:{ID:'2026-12-04 read-only production summary snapshot, harvest through 2025; duplicate observations removed',WA:'2026-12-04 read-only production summary snapshot of WDFW general hunts, harvest through 2025'},minimumHunters:50,minimumYears:3,minimumCohort:20,percentiles:[25,75,90],groups:result},null,2)+'\n');

