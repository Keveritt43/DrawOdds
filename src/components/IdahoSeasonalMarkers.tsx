'use client';
import {useEffect} from 'react';
import type {Map as MapLibreMap} from 'maplibre-gl';

const icon='idaho-seasonal-x';

export function useIdahoClosureIcon(map:MapLibreMap|null,ready:boolean){
 useEffect(()=>{
  if(!map||!ready||map.hasImage(icon))return;
  const canvas=document.createElement('canvas');
  canvas.width=20;canvas.height=20;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const draw=()=>{ctx.beginPath();ctx.moveTo(4,4);ctx.lineTo(16,16);ctx.moveTo(16,4);ctx.lineTo(4,16);ctx.stroke();};
  ctx.lineCap='round';ctx.strokeStyle='#fff';ctx.lineWidth=5;draw();
  ctx.strokeStyle='#be0018';ctx.lineWidth=3;draw();
  map.addImage(icon,ctx.getImageData(0,0,20,20),{pixelRatio:2});
  return ()=>{if(map.hasImage(icon))map.removeImage(icon);};
 },[map,ready]);
 return icon;
}
