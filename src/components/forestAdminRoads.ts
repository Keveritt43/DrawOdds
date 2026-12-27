import {roadHits} from '@/lib/roadHits';
import maplibregl, {type Map as MlMap, type MapMouseEvent, type FilterSpecification} from 'maplibre-gl';

const line='fs-admin-line',mark='fs-admin-mark';
export const adminFilter:FilterSpecification=['all',
 ['==',['get','kind'],'fs_admin'],
 ['==',['get','openforuseto'],'ADMIN'],
 ['==',['get','route_status'],'EX - EXISTING'],
 ['==',['get','accessClass'],-1],
];

export function addAdminRoads(map:MlMap,source:string,verifiedLayer:string){
 if(!map.hasImage(mark)){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=24;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  ctx.lineCap='round';
  ctx.beginPath();
  ctx.moveTo(5,5);ctx.lineTo(19,19);ctx.moveTo(19,5);ctx.lineTo(5,19);
  ctx.lineWidth=8;ctx.strokeStyle='#fff';ctx.stroke();
  ctx.lineWidth=5;ctx.strokeStyle='#bd001c';ctx.stroke();
  map.addImage(mark,ctx.getImageData(0,0,24,24),{pixelRatio:2});
 }
 if(!map.getLayer(line))map.addLayer({id:line,type:'line',source,minzoom:10,filter:adminFilter,
  paint:{'line-color':'#b5b9c5','line-width':3},layout:{visibility:'none'}},verifiedLayer);
 if(!map.getLayer(mark))map.addLayer({id:mark,type:'symbol',source,minzoom:10,filter:adminFilter,
  layout:{visibility:'none','symbol-placement':'line','symbol-spacing':55,'icon-image':mark,
   'icon-allow-overlap':true,'icon-ignore-placement':true}},'units-line');
}

export function showAdminRoads(map:MlMap,on:boolean){
 for(const id of [line,mark])if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'visible':'none');
}

export function removeAdminRoads(map:MlMap){
 for(const id of [mark,line])if(map.getLayer(id))map.removeLayer(id);
 if(map.hasImage(mark))map.removeImage(mark);
}

export function adminRoadPopup(map:MlMap,event:MapMouseEvent) {
 if(!map.getLayer(line)||map.getLayoutProperty(line,'visibility')!=='visible')return false;
 const p=roadHits(map,event.point,[mark,line])[0]?.properties;
 if(!p)return false;
 const content=document.createElement('div');
 content.style.whiteSpace='pre-line';content.style.color='#222';
 content.textContent=[p.name,p.id&&'Forest road '+p.id,'Administrative use only',
  'The Forest Service lists this road as closed to public motor vehicles. Check current travel orders and signs. Foot access is separate.'].filter(Boolean).join('\n');
 const link=document.createElement('a');
 link.target='_blank';link.rel='noopener noreferrer';
 link.href='https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RoadBasic_01/MapServer/1';
 link.textContent='Forest Service closed-road inventory';
 content.append(document.createElement('br'),link);
 new maplibregl.Popup({className:'road-popup',maxWidth:'320px'}).setLngLat(event.lngLat).setDOMContent(content).addTo(map);
 return true;
}
