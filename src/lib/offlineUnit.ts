import type {GeoJSONSource,Map} from 'maplibre-gl';
import type {ScoutItem} from './scouting';

// Redraw the site's unit geometry and selected user content on a clean canvas.
// Never read the WebGL canvas or fetch third-party basemap or overlay tiles.
export async function offlineUnit(map:Map,state:string,unit:string,items:ScoutItem[]){
 const source=map.getSource<GeoJSONSource>('units');
 const data=await source?.getData();
 if(data?.type!=='FeatureCollection')throw Error('Wait for the map to load.');
 const rings:number[][][]=[];
 for(const f of data.features){
  if(String(f.properties?.name)!==unit)continue;
  const g=f.geometry;
  if(g.type==='Polygon')rings.push(...g.coordinates);
  if(g.type==='MultiPolygon')for(const polygon of g.coordinates)rings.push(...polygon);
 }
 if(!rings.length)throw Error('Could not match the unit boundary.');
 let west=180,east=-180,south=90,north=-90;
 for(const ring of rings)for(const [x,y] of ring){
  west=Math.min(x,west);east=Math.max(x,east);south=Math.min(y,south);north=Math.max(y,north);
 }
 if(!(north>south&&east>west))throw Error('No usable outline.');
 const ratio=Math.cos((north+south)*Math.PI/360);
 const scale=Math.min(1340/((east-west)*ratio),1300/(north-south));
 const x=(lng:number)=>800+(lng-(west+east)/2)*scale*ratio;
 const y=(lat:number)=>850-(lat-(north+south)/2)*scale;
 const pins=items.filter(p=>p.kind==='pin'&&p.lng>=west&&p.lng<=east&&p.lat>=south&&p.lat<=north);
 if(pins.length>100)throw Error('Too many pins in this view. Download without pins.');
 const canvas=document.createElement('canvas');
 canvas.width=1600;canvas.height=1770+pins.length*46;
 const ctx=canvas.getContext('2d');
 if(!ctx)throw Error('Image creation unavailable.');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,1600,canvas.height);
 ctx.fillStyle='#173338';ctx.font='bold 48px sans-serif';
 ctx.fillText('DrawOdds   /   '+state+'   /   Unit '+unit,50,75,1260);
 ctx.fillText('N ↑',1410,75);
 ctx.font='28px sans-serif';ctx.fillText('Unit outline · '+new Date().toISOString().slice(0,10)+' · WGS84 decimal degrees · approximate scale',50,127);
 ctx.beginPath();
 for(const ring of rings){
  ring.forEach(([lng,lat],i)=>i?ctx.lineTo(x(lng),y(lat)):ctx.moveTo(x(lng),y(lat)));
  ctx.closePath();
 }
 ctx.fillStyle='#d9eee6';ctx.fill('evenodd');ctx.strokeStyle='#164e46';ctx.lineWidth=4;ctx.stroke();
 ctx.strokeStyle='#819b9b';ctx.lineWidth=1;
 for(let i=0;i<=6;i++){
  const lng=west+(east-west)*i/6,lat=north-(north-south)*i/6;
  ctx.beginPath();ctx.moveTo(x(lng),185);ctx.lineTo(x(lng),1510);
  ctx.moveTo(120,y(lat));ctx.lineTo(1480,y(lat));ctx.stroke();
  ctx.fillStyle='#224348';ctx.textAlign='center';ctx.fillText(lng.toFixed(4),x(lng),1550,Math.max(20,(x(east)-x(west))/7));
  ctx.textAlign='right';ctx.fillText(lat.toFixed(4),116,y(lat)+9,110);
 }
 ctx.textAlign='left';
 const miles=10**Math.floor(Math.log10(500*69.093/scale));
 const bar=miles*scale/69.093;
 ctx.fillRect(55,1600,bar,8);ctx.fillText(miles+' mi',72+bar,1615);
 ctx.fillText('For planning only. Verify boundaries, land access and current closures before entry.',55,1670);
 ctx.fillText('Pins within the map rectangle can fall outside the unit. Notes are omitted.',55,1713);
 pins.forEach((p,i)=>{
  const px=x(p.lng),py=y(p.lat);
  ctx.fillStyle='#b53310';ctx.beginPath();ctx.arc(px,py,21,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='white';ctx.textAlign='center';ctx.fillText(String(i+1),px,py+10,38);
  ctx.fillStyle='#173338';ctx.textAlign='left';ctx.fillText((i+1)+'. '+p.name,55,1760+i*46,850);
  ctx.fillText(p.lat.toFixed(6)+', '+p.lng.toFixed(6),950,1760+i*46);
 });
 const blob=await new Promise<Blob|null>(ok=>canvas.toBlob(ok,'image/png'));
 if(!blob)throw Error('Unable to create the map image.');
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download='DrawOdds-'+state+'-'+unit+'.png';
 a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
