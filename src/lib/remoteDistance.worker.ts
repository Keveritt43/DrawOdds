import {publicPatches,roadContact,bounds,readRoadBlock,remoteBands,type RemoteGrid} from './remoteDistance';

async function load(url:string){
 const response=await fetch(url+'?v=5');
 if(!response.ok||!response.body)throw Error('Could not load road data');
 return response;
}

self.onmessage=async({data}:{data:{grid:RemoteGrid,state:string,day:string,publicPixels?:Uint8ClampedArray}})=>{
 try{
  const {grid,state,day}=data;
  const base='/remote-roads/'+state.toLowerCase()+'/';
  const keys=await (await load(base+'index.json')).json() as string[];
  const extent=bounds(grid);
  const mask=new Uint8Array(extent.width*extent.height);
  let blocks=0;
  for(const key of keys){
   const [x,y]=key.split('_').map(Number);
   if(x*1000>=extent.x+extent.width||(x+1)*1000<=extent.x||
      y*1000>=extent.y||(y+1)*1000<=extent.y-extent.height)continue;
   const response=await load(base+key+'.bin.gz');
   const raw=await new Response(response.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
   readRoadBlock(new Uint8Array(raw),x,y,day,extent,mask);
   blocks++;
  }
  if(!blocks)throw Error('Missing coverage');
  const bands=data.publicPixels?publicPatches(grid.width,grid.height,data.publicPixels,roadContact(grid,mask)):remoteBands(grid,mask);
  self.postMessage({bands},{transfer:[bands.buffer]});
 }catch{
  self.postMessage({error:true});
 }
};
