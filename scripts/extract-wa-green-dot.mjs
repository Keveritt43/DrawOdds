// Extract the 2026 DNR PDF's named Green Dot road layer using the same page crop
// and georeferencing as the official-map images. Separate jeep-trail layers are excluded.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import * as pdf from 'pdfjs-dist/legacy/build/pdf.mjs';
const require=createRequire(import.meta.url);
const sharp=createRequire(require.resolve('next/package.json'))('sharp');
const sheets=JSON.parse(readFileSync('data/wa-green-dot-sheets.json','utf8'));
const jeepSheets=new Set(['murray','oakcreek','ahtanum']);
for (const [name,sheet] of Object.entries(sheets)) {
 const [left,top,width,height]=sheet.crop;
 const data=new Uint8Array(readFileSync(`out/wa-green-dot/${name}-current.pdf`));
 const doc=await pdf.getDocument({data}).promise;
 const groups=(await doc.getOptionalContentConfig()).getGroups();
 for(const [layer,suffix,color] of [['DNR Green Dot Roads','green','#00d1e9'],...(name==='naneum'?[['Green Dot Seasonal Closure - March 1 to April 15','seasonal-closure','#be0018']]:[]),...(jeepSheets.has(name)?[['DNR Green Jeep Trail','jeep','#e16cfa']]:[])]){
 const ids=new Set(Object.entries(groups).filter(([,g])=>g.name===layer).map(([id])=>id));
 if(!ids.size)throw Error(`No Green Dot road layer in ${name}`);
 const page=await doc.getPage(1),ops=await page.getOperatorList(),viewport=page.getViewport({scale:120/72});
 let matrix=[1,0,0,1,0,0],stack=[],active=false,paths=[],crosses=[],points=0;
 for(let i=0;i<ops.fnArray.length;i++){
  const op=ops.fnArray[i],a=ops.argsArray[i];
  if(op===pdf.OPS.save||op===pdf.OPS.paintFormXObjectBegin){stack.push(matrix.slice());if(op===pdf.OPS.paintFormXObjectBegin&&a?.[0])matrix=pdf.Util.transform(matrix,a[0]);}
  else if(op===pdf.OPS.restore||op===pdf.OPS.paintFormXObjectEnd){if(!stack.length)throw Error('Unbalanced PDF graphics state');matrix=stack.pop();}
  else if(op===pdf.OPS.transform)matrix=pdf.Util.transform(matrix,a);
  else if(op===pdf.OPS.beginMarkedContentProps&&ids.has(a[1]?.id))active=true;
  else if(op===pdf.OPS.endMarkedContent)active=false;
  else if(active&&op===pdf.OPS.constructPath){
   const transform=pdf.Util.transform(viewport.transform,matrix),codes=a[0],coords=a[1];let pos=0,path='',previous,remaining=12;
   let first, markerCount=crosses.length;
   for(const code of codes){if(code!==pdf.OPS.moveTo&&code!==pdf.OPS.lineTo)throw Error(`Unexpected Green Dot geometry ${code}`);const [x,y]=pdf.Util.applyTransform([coords[pos++],coords[pos++]],transform);const current=[x-left,y-top];
    first??=current;
    if(suffix==='seasonal-closure'&&code===pdf.OPS.lineTo&&previous){
     const distance=Math.hypot(current[0]-previous[0],current[1]-previous[1]);
     while(remaining<=distance){
      const t=remaining/distance, cx=previous[0]+t*(current[0]-previous[0]),cy=previous[1]+t*(current[1]-previous[1]);
      crosses.push(`M${cx-4} ${cy-4}l8 8m0 -8l-8 8`);remaining+=25;
     }
     remaining-=distance;
    } else remaining=12;
    previous=current;
    path+=`${code===pdf.OPS.moveTo?'M':'L'}${current[0].toFixed(1)} ${current[1].toFixed(1)}`;points++;}
   if(suffix==='seasonal-closure'&&first&&previous&&crosses.length===markerCount){
    const x=(first[0]+previous[0])/2,y=(first[1]+previous[1])/2;
    crosses.push(`M${x-4} ${y-4}l8 8m0 -8l-8 8`);
   }
   if(pos!==coords.length)throw Error('Unexpected coordinate count');paths.push(path);
  }
 }
 if(points<2)throw Error(`Too few points in ${name}`);
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><path d="${paths.join('')}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${crosses.length?`<path d="${crosses.join('')}" stroke="white" stroke-width="4" fill="none"/><path d="${crosses.join('')}" stroke="${color}" stroke-width="2" fill="none"/>`: ''}</svg>`;
 await sharp(Buffer.from(svg)).png().toFile(`public/washington-access/maps/${name}-${suffix}-2026.png`);
 console.log(name,suffix,ids.size,paths.length,points,svg.length);
}
}
