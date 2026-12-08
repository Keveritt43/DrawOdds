'use client';
import {useState} from 'react';
import type {Map as MlMap} from 'maplibre-gl';
import grids from '../../data/mt-fire-grid.json';
import {StateProvider} from './StateContext';
import {UnitMap} from './UnitMap';
import {Montana620Access} from './Montana620Access';
import {RegionalRoads} from './RegionalRoads';
import {IdahoOverlapExplorer,type ExplorerGrid} from './IdahoOverlapExplorer';

export function MontanaDistrictExplorerMap({district,antelope,nr,savedUnits,signedIn}:{district:string;antelope:boolean;nr:boolean;savedUnits:string[];signedIn:boolean}) {
 const [map,setMap]=useState<MlMap|null>(null),[open,setOpen]=useState(false);
 const grid=(grids as Record<string,ExplorerGrid>)[district];
 return <StateProvider code="MT">
  {grid?<IdahoOverlapExplorer unit={district} state="MT" gridOverride={grid} sharedMap={map} open={open} onOpenChange={setOpen}/>:<p className="small muted">Terrain and wildfire layers are not yet available for this district.</p>}
  {district==='A620' && antelope
    ? <Montana620Access map={map} open={open}/>
    : <RegionalRoads state="MT" map={map} open={open}/>}
  <div className="card" style={{padding:0,overflow:'hidden',minHeight:480}}><UnitMap nr={nr} focus={district} unitSet={antelope?'antelope':'deer-elk'} savedUnits={savedUnits} signedIn={signedIn} height="480px" bare onMapReady={setMap} exploring={open}/></div>
 </StateProvider>;
}
