export type Fix = {lng:number;lat:number;feet:number|null};
export type ScoutItem = Fix & {
 id:string; name:string; note:string; state:string; kind:'pin'|'area'; zoom:number;
 accuracy:number|null;
};
export const scoutKey='drawodds.scouting.v1';

export function isScoutItem(value:unknown):value is ScoutItem {
 if(!value||typeof value!=='object')return false;
 const p=value as ScoutItem;
 return typeof p.id==='string' && !!p.id && typeof p.state==='string' &&
  typeof p.name==='string' && p.name.length>0 && p.name.length<=70 &&
  typeof p.note==='string' && p.note.length<=600 && ['pin','area'].includes(p.kind) &&
  Number.isFinite(p.lng)&&Math.abs(p.lng)<=180 && Number.isFinite(p.lat)&&Math.abs(p.lat)<=90 &&
  Number.isFinite(p.zoom)&&p.zoom>=0&&p.zoom<=24 &&
  (p.feet===null||Number.isFinite(p.feet)) && (p.accuracy===null||(Number.isFinite(p.accuracy)&&p.accuracy>=0));
}
export function parseScouts(raw:string|null):ScoutItem[]{
 const rows:unknown=raw===null?[]:JSON.parse(raw);
 if(!Array.isArray(rows)||!rows.every(isScoutItem)||new Set(rows.map(p=>p.id)).size!==rows.length)
  throw Error('Unreadable scouting records');
 return rows;
}
export function gpsFix(c:Pick<GeolocationCoordinates,'longitude'|'latitude'|'altitude'|'accuracy'>){
 return {lng:c.longitude,lat:c.latitude,accuracy:Math.round(c.accuracy*3.28084),
  feet:c.altitude!==null&&Number.isFinite(c.altitude)?Math.round(c.altitude*3.28084):null};
}
export function measure(a:Fix,b:Fix){
 const rad=Math.PI/180;
 const h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lng-a.lng)*rad/2)**2;
 return {miles:3958.7613*2*Math.asin(Math.min(1,Math.sqrt(h))),
  change:a.feet===null||b.feet===null?null:b.feet-a.feet};
}
