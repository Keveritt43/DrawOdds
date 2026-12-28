import {icsFor} from './applyInfo';
export type PlanEntry={
 id:string;state:string;name:string;date:string;upfront:number|null;extra:number|null;submitted:boolean;
};
export function planKey(owner:string|null){
 return 'drawodds.application-calendar.v1:'+JSON.stringify(owner);
}
export function cents(input:string):number|null {
 const value=input.trim();
 if(!value)return null;
 if(!/^\d{1,7}(\.\d{1,2})?$/.test(value))throw Error('Enter a dollar amount with up to two decimal places.');
 return Math.round(Number(value)*100);
}
function validCost(n:unknown){
 return n===null||(typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<1e9);
}
export function readPlan(raw:string|null):PlanEntry[]{
 const rows=raw===null?[]:JSON.parse(raw);
 if(!Array.isArray(rows)||rows.some(p=>!p||
  typeof p.id!=='string'||!/^[a-z0-9-]{1,64}$/i.test(p.id)||
  typeof p.state!=='string'||!/^[A-Z]{2}$/.test(p.state)||
  typeof p.name!=='string'||!p.name.trim()||p.name.length>150||/[\r\n]/.test(p.name)||
  typeof p.date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(p.date)||new Date(p.date).toISOString().slice(0,10)!==p.date||
  !validCost(p.upfront)||!validCost(p.extra)||typeof p.submitted!=='boolean')||
  new Set(rows.map(p=>p.id)).size!==rows.length)throw Error('Invalid application data.');
 return rows.sort((a,b)=>a.date.localeCompare(b.date));
}
export function budget(rows:PlanEntry[],field:'extra'|'upfront'){
 let total=0,known=0;
 for(const row of rows){
  const n=row[field];
  if(n!==null){total+=n;known++;}
 }
 return {total:known?total:null,missing:rows.length-known};
}
export function applicationFile(rows:PlanEntry[]){
 return icsFor(rows.filter(p=>!p.submitted).map(p=>({
  uid:p.id,title:p.state+' · Apply for '+p.name,start:new Date(p.date),end:new Date(p.date),
  note:'Personal target date. Check the agency deadline and time zone.'
 })));
}
