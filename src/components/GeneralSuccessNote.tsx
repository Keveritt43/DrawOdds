import React from 'react';
import type { HuntSummary } from '@prisma/client';
import { generalSuccessReference } from '@/lib/generalSuccess';
import { pct, successVerdict } from '@/lib/format';

/** Describes the observed harvest rate only. This does not participate in Quality or Opportunity. */
export function GeneralSuccessNote({ r }: { r: HuntSummary }) {
  if (!(r.type === 'GENERAL' || r.nrTag) || !['DEER','ELK'].includes(r.species) || r.success5 === null) return null;
  const ref=generalSuccessReference(r);
  const verdict=successVerdict(r.success5,r.species,r.weapon,'GENERAL',{state:r.state,nrTag:r.nrTag,antlerClass:r.antlerClass});
  const sources:Record<string,string>={ID:`https://idfg.idaho.gov/ifwis/huntplanner/stats/?game=${r.species.toLowerCase()}&season=general`,WA:'https://wdfw.wa.gov/hunting/management/game-harvest',UT:'https://wildlife.utah.gov/hunting/main-hunting-page/big-game/big-game-harvest-data.html',OR:'https://myodfw.com/articles/big-game-hunting-harvest-statistics',WY:'https://wgfd.wyo.gov/hunting-trapping/harvest-reports-surveys'};
  const scope=r.state==='ID' ? (r.nrTag ? 'Idaho general tags with the same species and reporting scope' : 'Idaho general seasons with the same species and weapon reporting scope') : `general hunts in ${r.state} with the same species and legal-animal class`;
  return <details className="small muted" style={{margin:'8px 0 12px'}}>
    <summary>How this harvest success compares</summary>
    {r.smallSample ? <p>This hunt has too few reported hunters for a reliable comparison.</p> : ref ? <p>{verdict.text}. Compared with {ref.count} {scope}: below {pct(ref.low,1)} is low, and {pct(ref.median,1)} or more is good (at or above the peer midpoint). The reference uses at least three reported seasons through 2025 and at least 50 pooled hunter-seasons per peer; thresholds are applied before rounding, and season and geographic reporting can differ. {r.state==='WY' ? ' Wyoming reports active licenses, not a verified count of unique people.' : ''} {r.state==='UT' ? ' Utah’s 2025 estimates are preliminary.' : ''} This comparison does not change Quality or Opportunity. {sources[r.state] && <a href={sources[r.state]}>Agency harvest reports</a>}</p> : <p>There are not enough comparable general hunts to establish a reliable comparison. The displayed harvest rate still reflects the available report.</p>}
  </details>;
}
