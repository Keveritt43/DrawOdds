import pages from '../../data/mt/lincoln-atlas.json';

// Each frame is the main map viewport of a printed atlas sheet. Smaller inset
// sheets come first. Overlap is intentional, especially near page edges.
export function lincolnSheets(lon:number,lat:number) {
 if(!Number.isFinite(lon)||!Number.isFinite(lat))return [];
 const matches:{sheet:number;url:string;area:number}[]=[];
 for(const [id,points] of Object.entries(pages)){
  let inside=false;
  let area=0;
  for(let i=0;i<points.length;i++){
   const [x,y]=points[i];
   const [u,v]=points[(i+1)%points.length];
   if((y>lat)!==(v>lat) && lon<(u-x)*(lat-y)/(v-y)+x)inside=!inside;
   area+=x*v-u*y;
  }
  if(inside)matches.push({
   sheet:Number(id),
   area:Math.abs(area)/2,
   url:'https://lincolncountymt.us/wp-content/uploads/2025/07/Lincoln-County-Road-Atlas-2025.pdf#page='+(Number(id)+4),
  });
 }
 return matches.sort((a,b)=>a.area-b.area);
}
