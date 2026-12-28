import {mvumDateStatus} from './mvumSeason';

export const roadMiles=[0.5,1,2,3] as const;
export type RoadMiles=typeof roadMiles[number];
export type RemoteGrid={corners:number[][]; width:number; height:number};
export const metersPerMile=1609.344;
export const latitudeStep=110.5; // lower bound for a thousandth of a degree on these maps
const radians=Math.PI/180;
const mercator=(lat:number)=>Math.asinh(Math.tan(lat*radians));
const latitude=(y:number)=>Math.atan(Math.sinh(y))/radians;

export function bounds(grid:RemoteGrid){
 const [[west,north],,[east,south]]=grid.corners;
 // Include neighboring roads well beyond the largest three-mile exclusion.
 const x=Math.floor(west*1000)-85,y=Math.ceil(north*1000)+55;
 const width=Math.ceil(east*1000)+85-x,height=y-Math.floor(south*1000)+55;
 const dx=111*Math.cos(y/1000*radians);
 return {x,y,width,height,dx};
}

export function includeSchedule(dates:string[],day:string){
 if(!day||!dates.length)return true;
 const [,month,date]=day.split('-').map(Number);
 return !month||!date||dates.some(d=>mvumDateStatus(d,month,date)!=='closed');
}

// One file per degree. Each schedule stores sorted pixel offsets as little-endian deltas.
// Any overlapping open or unknown schedule keeps the road in the calculation.
export function readRoadBlock(bytes:Uint8Array,x:number,y:number,day:string,
 extent:ReturnType<typeof bounds>,mask:Uint8Array){
 const newline=bytes.indexOf(10);
 if(newline<1)throw Error('Missing road block header');
 const rows=JSON.parse(new TextDecoder().decode(bytes.subarray(0,newline))) as [string[],number][];
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let offset=newline+1;
 for(const [dates,length] of rows){
  if(!Number.isInteger(length)||length<1||length>1e6)throw Error('Invalid road block count');
  if(!includeSchedule(dates,day)){offset+=length*4;continue;}
  let pos=0;
  for(let i=0;i<length;i++){
   pos+=data.getUint32(offset,true);offset+=4;
   if(pos>=1e6)throw Error('Invalid road block position');
   const col=x*1000-extent.x+pos%1000;
   const row=extent.y-(y+1)*1000+Math.floor(pos/1000);
   if(col>=0&&row>=0&&col<extent.width&&row<extent.height)mask[row*extent.width+col]=1;
  }
 }
 if(offset!==bytes.byteLength)throw Error('Incomplete road block');
}

// Separable squared Euclidean distance transform. The first sweep finds the
// closest occupied column. Each column then uses the lower envelope of the
// parabolas contributed by the rows. Units are squared ground meters.
export function roadDistances(mask:Uint8Array,w:number,h:number,dx:number,dy:number){
 const d=new Float32Array(w*h);
 const empty=1e20;
 for(let y=0;y<h;y++){
  const base=y*w;
  let away=Infinity;
  for(let x=0;x<w;x++){
   away=mask[base+x]?0:away+dx;
   d[base+x]=Math.min(empty,away*away);
  }
  away=Infinity;
  for(let x=w-1;x>=0;x--){
   away=mask[base+x]?0:away+dx;
   d[base+x]=Math.min(d[base+x],away*away);
  }
 }
 const sites=new Int32Array(h),start=new Float64Array(h),cost=new Float64Array(h);
 const scale=dy*dy;
 for(let x=0;x<w;x++){
  let last=-1;
  for(let y=0;y<h;y++){
   const value=d[y*w+x];
   if(value>=empty)continue;
   let cut=-Infinity;
   while(last>=0){
    const k=sites[last];
    cut=(value-cost[last])/(2*scale*(y-k))+(y+k)/2;
    if(cut>start[last])break;
    last--;
   }
   last++;sites[last]=y;cost[last]=value;start[last]=last?cut:-Infinity;
  }
  if(last<0)continue;
  let k=0;
  for(let y=0;y<h;y++){
   while(k<last&&start[k+1]<=y)k++;
   d[y*w+x]=cost[k]+scale*(y-sites[k])**2;
  }
 }
 return d;
}

export function remoteBands(grid:RemoteGrid,mask:Uint8Array){
 const ext=bounds(grid);
 if(mask.length!==ext.width*ext.height)throw Error('Incorrect road grid size');
 const distances=roadDistances(mask,ext.width,ext.height,ext.dx,latitudeStep);
 const [[west,north],,[east,south]]=grid.corners;
 const top=mercator(north),dy=(top-mercator(south))/grid.height;
 const dx=(east-west)/grid.width;
 const result=new Uint8Array(grid.width*grid.height);
 // Account for both the occupied road cell and the entire displayed terrain
 // cell, including its offset from the road grid's sampling point.
 const margin=Math.hypot(ext.dx,latitudeStep)+Math.hypot(dx*1000*ext.dx,dy/radians*1000*latitudeStep)/2+5;
 const limits=roadMiles.map(m=>(m*metersPerMile+margin)**2);
 for(let y=0;y<grid.height;y++){
  const row=ext.y-Math.ceil(latitude(top-(y+.5)*dy)*1000);
  for(let x=0;x<grid.width;x++){
   const col=Math.floor((west+(x+.5)*dx)*1000)-ext.x;
   const d=distances[row*ext.width+col];
   result[y*grid.width+x]=d>limits[3]?4:d>limits[2]?3:d>limits[1]?2:d>limits[0]?1:0;
  }
 }
 return result;
}

// Web Mercator pixels cover less ground as latitude increases.
export function rowAcres(grid:RemoteGrid,y:number){
 const [[west,north],,[east,south]]=grid.corners;
 const top=mercator(north),dy=(top-mercator(south))/grid.height;
 return 6371008.8**2*(east-west)*radians/grid.width*(Math.tanh(top-y*dy)-Math.tanh(top-(y+1)*dy))/4046.8564224;
}

// Four shared edges only. A road sample describes geometry, never a right of entry.
export function publicPatches(width:number,height:number,rgba:Uint8ClampedArray,roads:Uint8Array){
 const count=width*height;
 if(rgba.length!==4*count||roads.length!==count)throw Error('Mismatched public land grid');
 const patches=new Uint8Array(count);
 const queue=new Uint32Array(count);
 let head=0,tail=0;
 for(let i=0;i<count;i++){
  if(!(rgba[4*i]&1))continue;
  patches[i]=roads[i]?1:2;
  if(roads[i])queue[tail++]=i;
 }
 function visit(i:number){
  if(patches[i]===2){patches[i]=1;queue[tail++]=i;}
 }
 while(head<tail){
  const i=queue[head++];
  if(i%width!==0)visit(i-1);
  if(i%width!==width-1)visit(i+1);
  if(i>=width)visit(i-width);
  if(i+width<count)visit(i+width);
 }
 return patches;
}

export function roadContact(grid:RemoteGrid,mask:Uint8Array){
 const ext=bounds(grid);
 if(mask.length!==ext.width*ext.height)throw Error('Missing road coverage');
 const [[west,north],,[east,south]]=grid.corners;
 const top=mercator(north),dy=(top-mercator(south))/grid.height;
 const dx=(east-west)/grid.width;
 const cells=new Uint8Array(grid.width*grid.height);
 // Assign each occupied road cell center to only one terrain pixel.
 for(let row=0;row<ext.height;row++){
  const y=Math.floor((top-mercator((ext.y-row-.5)/1000))/dy);
  if(y<0||y>=grid.height)continue;
  for(let col=0;col<ext.width;col++){
   if(!mask[row*ext.width+col])continue;
   const x=Math.floor(((ext.x+col+.5)/1000-west)/dx);
   if(x>=0&&x<grid.width)cells[y*grid.width+x]=1;
  }
 }
 return cells;
}
