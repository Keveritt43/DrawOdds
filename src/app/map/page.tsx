import { getResidency, getDraw, getState } from '@/lib/residency';
import Link from 'next/link';
import { StateProvider } from '@/components/StateContext';
import { StateTerrainMap } from '@/components/StateTerrainMap';
import { statewideMapHref } from '@/lib/savedMapViews';
import { UnitMap } from '@/components/UnitMap';
import { getFavorites } from '@/lib/favorites';
import { getPoints, getPointsStore } from '@/lib/points';
import { readMtPoints } from '@/lib/mtPoints';
import { readUtPoints } from '@/lib/utPoints';
import { readWaPoints } from '@/lib/waPoints';
import { readNmSettings } from '@/lib/nmSettings';
import { readOrPoints } from '@/lib/orPoints';
import { readNvPoints } from '@/lib/nvPoints';
import { readAzPoints } from '@/lib/azPoints';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Unit Map' };

export default async function MapPage({searchParams}:{searchParams:Promise<{state?:string | string[];terrain?:string}>}) {
  const query = await searchParams;
  const state = await getState(query.state);
  // Colorado, Montana and Utah shade by the hunter's saved points: the map's data is keyed by them
  const store = (await getPointsStore()).store as Record<string, unknown>;
  const points = state.code === 'CO' ? await getPoints('CO') : state.code === 'MT' ? readMtPoints(store) : state.code === 'UT' ? readUtPoints(store) : state.code === 'WA' ? readWaPoints(store) : state.code === 'NM' ? readNmSettings(store) : state.code === 'OR' ? readOrPoints(store) : state.code === 'NV' ? readNvPoints(store) : state.code === 'AZ' ? readAzPoints(store) : null;
  const [{ residency }, fav, draw] = await Promise.all([getResidency(undefined,state.code), getFavorites(), getDraw()]);
  const mapProps = {coPointsKey:points ? JSON.stringify(points) : '', draw,
    nr:points && (state.code === 'MT' || state.code === 'UT' || state.code === 'WA' || state.code === 'NM' || state.code === 'OR' || state.code === 'NV' || state.code === 'AZ') ? points.res === 'NONRESIDENT' : residency === 'NONRESIDENT',
    savedUnits:[...fav.units], signedIn:fav.signedIn};
  const key = state.code + draw + JSON.stringify(points);
  return <StateProvider code={state.code}>
    {query.terrain === '1' ? <StateTerrainMap key={key} {...mapProps}/> :
      <><div className="wrap" style={{paddingBlock:8}}><Link href={statewideMapHref(state.code)}>Explore statewide terrain</Link></div>
      <main className="mapbox"><UnitMap key={key} {...mapProps}/></main></>}
  </StateProvider>;
}
