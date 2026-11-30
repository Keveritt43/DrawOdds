'use client';
import { useEffect, useState } from 'react';
import meta from '../../data/id-visual-meta.json';

/** Days after which the drought and snow snapshot is called out as stale (USDM is weekly; NRCS daily). */
export const ID_CONDITIONS_STALE_DAYS = 21;
const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export function conditionsAgeDays(now: Date, droughtDate = meta.droughtDate): number {
  return Math.floor((now.getTime() - new Date(`${droughtDate}T12:00:00Z`).getTime()) / 86_400_000);
}

/** The conditions data is a checked-in snapshot and nothing refreshes it on its own (automatic sync is
 * off). Always say when it is from, and say plainly once it is old. Computed in the browser so a cached
 * page can't hide its age. */
export function IdahoConditionsAge({droughtDate=meta.droughtDate,snapshot=meta.snapshot,includeAccessSites=true}:{droughtDate?:string;snapshot?:string;includeAccessSites?:boolean} = {}) {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => setDays(conditionsAgeDays(new Date(),droughtDate)), [droughtDate]);
  const stale = days !== null && days > ID_CONDITIONS_STALE_DAYS;
  const dates = `Drought as of ${fmt(droughtDate)}; snow${includeAccessSites?', access sites':''} and wildfire as of ${fmt(snapshot)}.`;
  return stale
    ? <p className="small" role="status" style={{ background: 'var(--warn-bg)', color: 'var(--warn-ink)', borderRadius: 6, padding: '6px 10px', margin: '6px 0' }}>
        <b>Conditions are {Math.round(days / 7)} weeks old.</b> {dates} Current drought, snowpack and fires may differ; check the U.S. Drought Monitor and NRCS SNOTEL before planning on them.
      </p>
    : <p className="small muted" style={{ margin: '6px 0' }}>{dates}</p>;
}
