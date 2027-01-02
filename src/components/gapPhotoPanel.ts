import {gapPhoto,photoFilters} from '@/lib/gapPhotos';

export function gapPhotoPanel(key:string) {
  const photo=gapPhoto(key);
  if(!photo)return;
  const panel=document.createElement('details');
  const summary=document.createElement('summary');
  const label=photoFilters.find(f=>f.kind===photo.kind)!.label;
  const year=photo.year+(photo.year===2025?' provisional':'');
  summary.textContent='Aerial photo · '+year+' · '+label;
  summary.style.cssText='cursor:pointer;padding:7px 0;font-weight:600;color:#24553c';
  const note=document.createElement('div');
  note.textContent=photo.note+' Photo only. Through travel and permission are unconfirmed.';
  const frame=document.createElement('div');
  frame.style.cssText='position:relative;margin:5px 0';
  const img=document.createElement('img');
  img.alt='USDA NAIP '+year+' · '+photo.note;
  img.style.cssText='display:block;width:100%;aspect-ratio:1';
  img.onerror=()=>{frame.textContent='Photo unavailable.';};
  frame.append(img);
  panel.addEventListener('toggle',()=>{
    if(panel.open&&!img.src)img.src='/road-photos/'+key+'.jpg';
  });
  for(const [i,[x,y]] of photo.xy.entries()){
    const marker=document.createElement('span');
    marker.setAttribute('aria-hidden','true');
    marker.style.cssText='position:absolute;transform:translate(-50%,-50%);width:13px;height:13px;'+
      'box-shadow:0 0 0 1px black,inset 0 0 0 1px black;border-radius:50%;border:2px solid '+
      (i?'cyan':'yellow')+';left:'+x+'%;top:'+y+'%';
    frame.append(marker);
  }
  const open=document.createElement('a');
  open.href='/road-photos/review.html#'+key;
  open.rel='noopener noreferrer';
  open.target='_blank';
  open.textContent='Enlarge photo and check records';
  const credit=document.createElement('div');
  credit.textContent='Rings mark mapped road ends. USDA NAIP via '+(photo.year===2025?'Montana State Library':'INSIDE Idaho')+'.';
  panel.append(summary,note,frame,credit,open);
  return panel;
}
