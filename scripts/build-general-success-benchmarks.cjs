/** Rebuild state-specific general-hunt reference quantiles from a read-only production snapshot. */
const fs = require('node:fs');
const inputPath = process.argv[2];
if (!inputPath) throw Error('Provide the read-only general-hunt summary snapshot as the first argument.');
const rows = JSON.parse(fs.readFileSync(inputPath, 'utf8')).rows;
const groups = {}, seen = new Set();
for (const r of rows) {
  const state=r.state;
  if (!['ID','WA','UT','OR','WY'].includes(state) || r.type !== 'GENERAL' || !['DEER','ELK'].includes(r.species) || r.privateOnly || r.youthOnly ||
      !Number.isFinite(r.hunters5) || r.hunters5 < 50 || !Number.isFinite(r.harvest5) || r.harvest5 < 0 || r.harvest5 > r.hunters5 ||
      !(r.harvestYears >= 3) || r.harvestYears > 5 || (state === 'WY' && (r.species === 'DEER' || r.harvestBasis))) continue;
  const key = state === 'ID' ? `${state}:${r.species}:${r.nrTag ? 'TAG' : 'SEASON:'+r.weapon}` : `${state}:${r.species}:${r.antlerClass}`;
  // Repeated seasons or tag types can carry an identical unit-level observation. Count it once.
  const identity = `${key}:${(r.units??[]).slice().sort().join(',')}:${r.weapon}:${r.hunters5}:${r.harvest5}`;
  if (seen.has(identity)) continue;
  seen.add(identity);
  (groups[key] ??= []).push(r.harvest5 / r.hunters5);
}
const result = {};
for (const [key, vals] of Object.entries(groups)) {
  vals.sort((a,b)=>a-b);
  if (vals.length < 20) continue;
  const q=p=>vals[Math.floor((vals.length-1)*p)];
  const [low, median, high, top]=[q(.25),q(.50),q(.75),q(.90)];
  if (!(low > 0 && median > low && high > median && top > high)) continue;
  result[key] = { count:vals.length, low, median, high, top };
}
fs.writeFileSync('data/general-success-benchmarks.json',JSON.stringify({source:'2026-12-04 read-only production general-hunt summary snapshot; duplicate observations removed',minimumHunters:50,minimumYears:3,minimumCohort:20,percentiles:[25,50,75,90],groups:result},null,2)+'\n');
