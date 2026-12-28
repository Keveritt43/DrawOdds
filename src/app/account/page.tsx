import { ScoutingPlanner } from '@/components/ScoutingPlanner';
import Link from 'next/link';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { huntHref } from '@/lib/huntSlug';
import { getFavorites } from '@/lib/favorites';
import { getResidency, getState } from '@/lib/residency';
import { getPointsStore, readState } from '@/lib/points';
import { readMtPoints } from '@/lib/mtPoints';
import { readUtPoints } from '@/lib/utPoints';
import { readWaPoints } from '@/lib/waPoints';
import { readNmSettings } from '@/lib/nmSettings';
import { readOrPoints } from '@/lib/orPoints';
import { readNvPoints } from '@/lib/nvPoints';
import { readAzPoints } from '@/lib/azPoints';
import { parseUnitKey, unitKey, enabledStates } from '@/lib/states';
import { readPresets } from '@/lib/filterPresets';
import { evaluateHunt } from '@/lib/multiStateSearch';
import { withCoScores } from '@/lib/coScores';
import { getCoScoringContext } from '@/lib/coScoringContext';
import { pct, pctOdds, pct100, density, WEAPON, SPECIES_LABEL } from '@/lib/format';
import { dateRange } from '@/lib/coDisplay';
import { TrophyMark } from '@/components/HuntCards';
import type { PointOdds } from '@/lib/coHunt';
import { seasonsSummary } from '@/lib/tagSeasons';
import { doSignOut } from '@/app/actions';
import { HuntingPreferences } from '@/components/HuntingPreferences';
import { AccountMapViews } from '@/components/SavedMapViews';
import { readSavedMapViews } from '@/lib/savedMapViews';
import { AccountPresets } from '@/components/AccountPresets';
import { Star } from '@/components/Star';
import { MyApplications } from '@/components/MyApplications';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Account' };

export default async function Account() {
  const [session, {residency}, {store}, fav] = await Promise.all([auth(),getResidency(undefined,'ID'),getPointsStore(),getFavorites()]);
  const colorado=readState(store,'CO'), wyoming=readState(store,'WY'), montana=readMtPoints(store), utah=readUtPoints(store), washington=readWaPoints(store), newMexico=readNmSettings(store), oregon=readOrPoints(store), nevada=readNvPoints(store), arizona=readAzPoints(store), presets=readPresets(store);
  const mapViews = session?.user?.id ? readSavedMapViews(store) : [];
  const savedRefs=[...fav.units].map(parseUnitKey);
  const [units,hunts,apps]=await Promise.all([
    savedRefs.length?db.unit.findMany({where:{OR:savedRefs},select:{state:true,name:true,elkZone:true,publicPct:true}}):[],
    fav.hunts.size?db.hunt.findMany({where:{idfgId:{in:[...fav.hunts]}},include:{summaries:true},orderBy:{name:'asc'}}):[],
    session?.user?db.application.findMany({where:{userId:session.user.id},orderBy:[{year:'desc'},{createdAt:'desc'}]}):[],
  ]);
  const context=hunts.some(h=>h.state==='CO')?await getCoScoringContext():undefined;
  const settings={ID:residency,CO:colorado,WY:wyoming,MT:montana,UT:utah,WA:washington,NM:newMexico,OR:oregon,NV:nevada,AZ:arizona};
  return <main className="wrap account-page" style={{margin:'24px auto 48px',maxWidth:1000}}>
    <h1>Your account</h1>
    <p className="muted">{session?.user ? (session.user.email ?? 'Signed in with an account number.') : 'Testing without sign-in: preferences and favorite hunts/units are saved in this browser; named filters are saved on this device.'}</p>
    <nav className="account-links" aria-label="Account sections">
      <Link href="#scouting">Scouting and applications</Link>
      <Link href="#hunting-preferences">Hunting Preferences</Link>
      {enabledStates().map(state=><Link key={state.code} href={'#saved-'+state.code.toLowerCase()}>{state.name} Saved Items</Link>)}
    </nav>
    <ScoutingPlanner key={session?.user?.id??'visitor'} owner={session?.user?.id??null} states={enabledStates().map(s=>s.code)}
      hunts={hunts.flatMap(h=>h.summaries[0]?[{state:h.state,name:h.name,href:huntHref(h.summaries[0])}]:[])}
      units={units.map(u=>({state:u.state,name:u.name,href:'/units/'+encodeURIComponent(unitKey(u.state,u.name))}))}/>
    <HuntingPreferences idaho={residency} colorado={colorado} wyoming={wyoming} montana={enabledStates().some(s=>s.code==='MT')?montana:undefined} utah={enabledStates().some(s=>s.code==='UT')?utah:undefined} washington={enabledStates().some(s=>s.code==='WA')?washington:undefined} newMexico={enabledStates().some(s=>s.code==='NM')?newMexico:undefined} oregon={enabledStates().some(s=>s.code==='OR')?oregon:undefined} nevada={enabledStates().some(s=>s.code==='NV')?nevada:undefined} arizona={enabledStates().some(s=>s.code==='AZ')?arizona:undefined} openState={(await getState()).code}/>
    <section id="saved-items">
      <h2>Saved Filters, Map Views, Units &amp; Hunts</h2>
      <p className="small muted">Organized by state. A search spanning both states appears under each state.</p>
      {enabledStates().map(state=>{
        const stateUnits=units.filter(u=>u.state===state.code).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
        const stateHunts=hunts.filter(h=>h.state===state.code);
        const compareIds=stateHunts.flatMap(h=>h.summaries[0]?[h.summaries[0].id]:[]).slice(0,4);
        const entries=stateHunts.map(h=>{
          const raw=h.summaries[0];
          const result=raw?evaluateHunt(raw.state==='CO'?withCoScores(raw,context):raw,settings,'proj'):null;
          return {h,raw,result};
        });
        const species=[...new Set(entries.map(({h})=>h.species))].sort((a,b)=>(SPECIES_LABEL[a]??a).localeCompare(SPECIES_LABEL[b]??b));
        return <details className="card account-state" id={'saved-'+state.code.toLowerCase()} key={state.code} open>
          <summary><h2>{state.name}</h2></summary>
          <p className="small"><Link href={'/hunts?states='+state.code}>Find {state.name} Hunts</Link> · <a href={'/api/state?code='+state.code+'&next=%2Fmap'}>{state.name} Unit Map</a></p>
          <h3>Saved Filters</h3>
          <AccountPresets state={state.code} owner={fav.userId} initial={presets}/>
          <h3 id={'map-views-'+state.code.toLowerCase()}>Saved Map Views</h3>
          <AccountMapViews state={state.code} owner={session?.user?.id ?? null} initial={mapViews.filter(view=>view.state===state.code)}/>
          <h3>Favorite Units</h3>
          {!stateUnits.length&&<p className="small muted">No favorite units yet. Tap the ☆ on a unit page or map.</p>}
          <div className="account-unit-list">{stateUnits.map(u=>{
            const key=unitKey(u.state,u.name),draw=/^[SG]/.test(u.name)?'&draw=msg':'';
            return <div key={key} className="account-unit"><Star kind="unit" id={key} saved signedIn={fav.signedIn}/>
              <Link href={'/units/'+encodeURIComponent(key)}><b>Unit {u.name}</b></Link>
              <span className="small muted">{u.elkZone?u.elkZone+' · ':''}{pct100(u.publicPct)} public</span>
              <Link className="small" href={'/hunts?states='+u.state+'&unit='+encodeURIComponent(u.state+':'+u.name)+draw}>Hunts in this unit</Link>
            </div>;
          })}</div>
          <h3>Favorite Hunts</h3>
          {!stateHunts.length&&<p className="small muted">No favorite hunts yet. Tap the ☆ next to a hunt.</p>}
          {compareIds.length>1&&<p><Link href={'/compare?ids='+compareIds.map(encodeURIComponent).join(',')}>Compare saved {state.name} hunts</Link><span className="small muted"> (up to four)</span></p>}
          {stateHunts.length>0&&<p className="small muted">Your odds use your saved settings and the next-draw projection where available. Historical results and over-the-counter availability are labeled below; projections are estimates. Hunts are sorted by your odds, highest first. Draw and fill multiplies those odds by historical success and assumes the two are applicable together.</p>}
          {species.map(sp=>{
            const speciesEntries=entries.filter(({h})=>h.species===sp);
            const weapons=[...new Set(speciesEntries.map(({h})=>h.weapon))].sort((a,b)=>(WEAPON[a]??a).localeCompare(WEAPON[b]??b));
            return <details className="account-hunt-group" key={sp} open><summary><b>{SPECIES_LABEL[sp]??sp}</b> <span className="small muted">({speciesEntries.length})</span></summary>
              {weapons.map(weapon=>{
                const rows=speciesEntries.filter(({h})=>h.weapon===weapon).sort((a,b)=>{
                  const ao=a.result?.odds, bo=b.result?.odds;
                  if (ao == null && bo != null) return 1;
                  if (bo == null && ao != null) return -1;
                  return (bo??0)-(ao??0) || a.h.name.localeCompare(b.h.name,undefined,{numeric:true});
                });
                return <details className="account-weapon-group" key={weapon} open><summary><b>{WEAPON[weapon]??weapon}</b> <span className="small muted">({rows.length})</span></summary>
                  <div className="htable-wrap"><table className="results compare">
                    <thead><tr><th>Hunt</th><th>Season</th><th>Your odds</th><th>Success</th><th>Hunters/mi²</th><th>Draw and fill estimate</th></tr></thead>
                    <tbody>{rows.map(({h,raw,result})=>{
                      const tagSeason=raw ? seasonsSummary(raw.tagSeasons,2) : '';
                      const season=tagSeason || (raw ? dateRange(raw.openDate,raw.closeDate) : 'Not offered this season');
                      const projectedYear=raw?.state==='CO' ? (raw.pointOdds as unknown as PointOdds | null)?.projYear : null;
                      const basis=result?.basis.startsWith('Projected') && projectedYear ? `${projectedYear} ${result.basis.toLowerCase()}` : result?.basis;
                      return <tr key={h.idfgId}><td><div className="star-head"><Star kind="hunt" id={h.idfgId} saved signedIn={fav.signedIn}/>{raw?<Link href={huntHref(raw)}>{raw.name}</Link>:h.name}{result&&<TrophyMark score={result.r.scoreTrophy} hunt={result.r}/>}</div>
                        {basis&&<p className="small muted">{basis}</p>}</td>
                        <td>{season || 'Dates unavailable'}{tagSeason && (raw?.tagSeasons as {year?:number})?.year ? <span className="small muted"> ({(raw?.tagSeasons as {year?:number}).year})</span> : null}</td>
                        <td>{pctOdds(result?.odds??null)}</td><td>{pct(result?.r.success5??null)}</td><td>{density(result?.r.huntersSqMi??null)}</td>
                        <td>{pct(result?.odds!=null&&result.r.success5!=null?result.odds*result.r.success5:null)}</td></tr>;
                    })}</tbody>
                  </table></div>
                </details>;
              })}
            </details>;
          })}
        </details>;
      })}
    </section>
    {session?.user?<><MyApplications apps={apps}/><p className="small"><Link href="/planner">Plan this year&apos;s applications →</Link> · <a href="/api/calendar">Idaho application windows</a></p><form action={doSignOut}><button className="btn" type="submit">Sign out</button></form></>:
      <p className="small muted">Application history requires sign-in.{process.env.AUTH_RESEND_KEY&&<> <Link href="/login">Sign in</Link></>}</p>}
  </main>;
}
