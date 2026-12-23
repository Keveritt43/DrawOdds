'use client';
import {useState} from 'react';
import type {Map as MlMap} from 'maplibre-gl';
import grids from '../../data/co-fire-grid.json';
import {StateProvider} from './StateContext';
import {UnitMap} from './UnitMap';
import {RegionalRoads} from './RegionalRoads';
import {IdahoOverlapExplorer,type ExplorerGrid} from './IdahoOverlapExplorer';

/** Colorado and Idaho share the same cell logic and one mounted unit map. */
export function ColoradoUnitExplorerMap({unit,nr,savedUnits,signedIn}:{unit:string;nr:boolean;savedUnits:string[];signedIn:boolean}) {
 const [map,setMap]=useState<MlMap|null>(null),[open,setOpen]=useState(false);
 const grid=(grids as Record<string,ExplorerGrid>)[unit];
 return <StateProvider code="CO">
  {grid?<IdahoOverlapExplorer unit={unit} state="CO" gridOverride={grid} sharedMap={map} open={open} onOpenChange={setOpen}/>:<p className="small muted">Terrain and wildfire layers are not yet available for this unit.</p>}
  <RegionalRoads state="CO" map={map} open={open}/>
  <div className="card" style={{padding:0,overflow:'hidden',minHeight:480}}><UnitMap nr={nr} focus={unit} savedUnits={savedUnits} signedIn={signedIn} height="480px" bare onMapReady={setMap} exploring={open}/></div>
 </StateProvider>;
}
