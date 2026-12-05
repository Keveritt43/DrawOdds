import benchmarkData from '../../data/general-success-benchmarks.json';

/** Stable, unweighted hunt-row reference quantiles; raw harvest rates are never changed. */
export function generalSuccessReference(r: {state?: string; species: string; type: string; nrTag?: boolean | null; weapon: string; antlerClass?: string | null}) {
  if (!['ID', 'WA', 'UT', 'OR', 'WY'].includes(r.state ?? '') || !(r.type === 'GENERAL' || r.nrTag) || !['DEER', 'ELK'].includes(r.species)) return null;
  const key = r.state === 'ID'
    ? `ID:${r.species}:${r.nrTag ? 'TAG' : `SEASON:${r.weapon}`}`
    : `${r.state}:${r.species}:${r.antlerClass}`;
  return (benchmarkData.groups as Record<string, {count:number; low:number; median:number; high:number; top:number}>)[key] ?? null;
}
