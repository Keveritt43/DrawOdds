'use client';
import {owyheeNotice,owyheeRoads,owyheeUnits} from '@/lib/roadAccessNotes';
import {useState} from 'react';
import type {Map as MlMap} from 'maplibre-gl';
import {StateProvider} from './StateContext';
import {UnitMap} from './UnitMap';
import {IdahoOverlapExplorer} from './IdahoOverlapExplorer';
import {IdahoConditionsCharts} from './IdahoConditionsCharts';
import {IdahoAccessRoutes} from './IdahoAccessRoutes';
import {RegionalRoads} from './RegionalRoads';
import type {StudyLite} from './MigrationLayers';

/** Keep one map mounted while Explore adds or removes its layers. */
export function IdahoUnitExplorerMap({unit,draw,savedUnits,signedIn,nr,migrations}:{unit:string;draw:'DEP'|'MSG';savedUnits:string[];signedIn:boolean;nr:boolean;migrations:StudyLite[]}) {
  const [map,setMap]=useState<MlMap|null>(null);
  const [open,setOpen]=useState(false);
  return <StateProvider code="ID">
    <IdahoOverlapExplorer unit={unit} sharedMap={map} open={open} onOpenChange={setOpen}/>
    {['36','48','49','50','54'].includes(unit)
      ? <IdahoAccessRoutes unit={unit} map={map} open={open}/>
      : <RegionalRoads state="ID" map={map} open={open}/>}
    {open&&owyheeUnits.includes(unit)&&<details className="card" style={{padding:12,marginBottom:12}}>
      <summary style={{cursor:'pointer',fontWeight:700}}>Owyhee County · winter closure notice (Nov 2026)</summary>
      <p>Owyhee County reported passenger vehicle closures on parts of the road network. Blue roads can be affected even without a red X.</p>
      <p>The notice lists Silver City, Bachman Grade, Mud Flat, Rowland, Buckhorn, Mary’s Creek, Cow Creek, Flint Creek, Juniper Mountain and Jordan Creek roads.</p>
      <a href={owyheeNotice} target="_blank" rel="noopener noreferrer">Read the county notice and section limits (PDF)</a>
      <p>Some limits are missing. Confirm current conditions and any reopening with <a href={owyheeRoads} target="_blank" rel="noopener noreferrer">County Road &amp; Bridge</a> before driving.</p>
    </details>}
    <div className="card" style={{padding:0,overflow:'hidden',minHeight:480}}>
      <UnitMap key={draw} draw={draw} savedUnits={savedUnits} signedIn={signedIn} nr={nr} focus={unit} height="480px" bare migrations={migrations} onMapReady={setMap} exploring={open}/>
    </div>
    {open && <IdahoConditionsCharts unit={unit}/>}
  </StateProvider>;
}
