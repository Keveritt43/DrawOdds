'use client';
import {useState} from 'react';
import type {Map as MlMap} from 'maplibre-gl';
import grids from '../../data/ut-fire-grid.json';
import {StateProvider} from './StateContext';
import {UnitMap} from './UnitMap';
import {RegionalRoads} from './RegionalRoads';
import {IdahoOverlapExplorer,type ExplorerGrid} from './IdahoOverlapExplorer';
export function UtahUnitExplorerMap({unit,nr,savedUnits,signedIn}:{unit:string;nr:boolean;savedUnits:string[];signedIn:boolean}) {
 const [map,setMap]=useState<MlMap|null>(null),[open,setOpen]=useState(false);
 const grid=(grids as Record<string,ExplorerGrid>)[unit];
 return <StateProvider code="UT">
  {grid?<IdahoOverlapExplorer unit={unit} state="UT" gridOverride={grid} sharedMap={map} open={open} onOpenChange={setOpen}/>:<p className="small muted">Terrain and wildfire layers are not yet available for this unit.</p>}
  {unit==='841'&&<p className="small muted">The terrain map and land summary use different estimates for this boundary. Check the land manager&apos;s current maps before planning access.</p>}
  <RegionalRoads state="UT" map={map} open={open}/>
  <div className="card" style={{padding:0,overflow:'hidden',minHeight:480}}><UnitMap nr={nr} focus={unit} savedUnits={savedUnits} signedIn={signedIn} height="480px" bare isolateBoundary onMapReady={setMap} exploring={open}/></div>
 </StateProvider>;
}
