'use client';
import {useState} from 'react';
import type {Map as MlMap} from 'maplibre-gl';
import grids from '../../data/wa-fire-grid.json';
import {WashingtonAccessRoutes} from './WashingtonAccessRoutes';
import {StateProvider} from './StateContext';
import {UnitMap} from './UnitMap';
import {IdahoOverlapExplorer,type ExplorerGrid} from './IdahoOverlapExplorer';
export function WashingtonUnitExplorerMap({unit,nr,savedUnits,signedIn}:{unit:string;nr:boolean;savedUnits:string[];signedIn:boolean}) {
 const [map,setMap]=useState<MlMap|null>(null),[open,setOpen]=useState(false);
 const grid=(grids as Record<string,ExplorerGrid>)[unit];
 return <StateProvider code="WA">
  {grid?<IdahoOverlapExplorer unit={unit} state="WA" gridOverride={grid} sharedMap={map} open={open} onOpenChange={setOpen}/>:<p className="small muted">Terrain and wildfire layers are not yet available for this unit.</p>}
  {['328','329','334','340'].includes(unit)&&<WashingtonAccessRoutes map={map} unit={unit} open={open}/>}
  <div className="card" style={{padding:0,overflow:'hidden',minHeight:480}}><UnitMap nr={nr} focus={unit} savedUnits={savedUnits} signedIn={signedIn} height="480px" bare isolateBoundary onMapReady={setMap} exploring={open}/></div>
 </StateProvider>;
}
