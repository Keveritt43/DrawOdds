// Run after scripts/gap_photos.py. Reuse exactly the map's road notes and source links.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {gapLinks,reviewNote} from '../src/lib/roadChecks';
import {gapPhoto,photoFilters} from '../src/lib/gapPhotos';

const folder='public/road-photos/';
const rows=[];
for(const state of ['ID','MT']){
  const features=JSON.parse(readFileSync('public/road-facilities/'+state.toLowerCase()+'-gaps.geojson','utf8')).features;
  for(const feature of features){
    const p=feature.properties;
    const key=p.reviewKey;
    const photo=gapPhoto(key);
    if(!photo)continue;
    const at=feature.geometry.coordinates;
    const lines=reviewNote(p,'')!.lines.filter(Boolean);
    rows.push({...photo,key,state,at,county:p.county,name:p.endNames||p.route||'Unnamed road',
      feet:Math.round(Number(p.meters)*3.28084),lines,links:gapLinks(p,at)});
  }
}
rows.sort((a,b)=>a.state.localeCompare(b.state)||a.county.localeCompare(b.county)||a.key.localeCompare(b.key));
const data={rows,filters:photoFilters};
writeFileSync(folder+'records.json',JSON.stringify(data)+'\n');
const offline={...data,rows:rows.map(r=>({...r,image:'data:image/jpeg;base64,'+
  readFileSync(folder+r.key+'.jpg').toString('base64')}))};
const page=readFileSync(folder+'review.html','utf8');
mkdirSync('out',{recursive:true});
writeFileSync('out/ID-MT-149-aerial-review.html',page.replace('/* offline */ null',
  ()=>JSON.stringify(offline).replace(/</g,'\\u003c')));
