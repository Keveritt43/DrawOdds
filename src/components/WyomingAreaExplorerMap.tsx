'use client';
import {useState} from 'react';
import type {Map as MlMap} from 'maplibre-gl';
import grids from '../../data/wy-fire-grid.json';
import {StateProvider} from './StateContext';
import {UnitMap} from './UnitMap';
import {RegionalRoads} from './RegionalRoads';
import {IdahoOverlapExplorer,type ExplorerGrid} from './IdahoOverlapExplorer';

export function WyomingAreaExplorerMap({area,nr,savedUnits,signedIn}:{area:string;nr:boolean;savedUnits:string[];signedIn:boolean}) {
 const [map,setMap]=useState<MlMap|null>(null),[open,setOpen]=useState(false);
 const grid=(grids as Record<string,ExplorerGrid>)[area];
 const species=area[0] as 'A'|'D'|'E';
 return <StateProvider code="WY">
  {grid?<IdahoOverlapExplorer unit={area} state="WY" gridOverride={grid} sharedMap={map} open={open} onOpenChange={setOpen}/>:<p className="small muted">Terrain and wildfire layers are not yet available for this hunt area.</p>}
  <RegionalRoads state="WY" map={map} open={open}/>
  <div className="card" style={{padding:0,overflow:'hidden',minHeight:480}}><UnitMap nr={nr} focus={area} wySpeciesPrefix={species} savedUnits={savedUnits} signedIn={signedIn} height="480px" bare onMapReady={setMap} exploring={open}/></div>
 </StateProvider>;
}
