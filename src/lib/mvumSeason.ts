/** Forest Service MVUM date ranges are dates open to the stated vehicle type. */
export type SeasonalStatus = 'open' | 'closed' | 'unknown';
export function mvumDateStatus(value: unknown, month: number, day: number): SeasonalStatus {
 if(typeof value!=='string'||!value.trim()) return 'unknown';
 const current=month*100+day;
 const parts=value.split(',');
 const valid=(m:number,d:number)=>m>=1&&m<=12&&d>=1&&d<=[31,29,31,30,31,30,31,31,30,31,30,31][m-1];
 let open=false;
 for(const part of parts){
  const match=part.trim().match(/^(\d{1,2})\/(\d{1,2})\s*-\s*(\d{1,2})\/(\d{1,2})$/);
  if(!match)return 'unknown';
  const [,a,b,c,d]=match.map(Number),start=a*100+b,end=c*100+d;
  if(!valid(a,b)||!valid(c,d))return 'unknown';
  if(start<=end?current>=start&&current<=end:current>=start||current<=end)open=true;
 }
 return open?'open':'closed';
}
/** Mark closed only when every designated vehicle class for the displayed layer is known closed. */
export function mvumVehicleStatus(properties:Record<string,unknown>, classes:string[], month:number, day:number):SeasonalStatus {
 const designated=classes.filter(k=>String(properties[k]??'').toLowerCase()==='open');
 if(!designated.length)return 'unknown';
 const results=designated.map(k=>mvumDateStatus(properties[`${k}_datesopen`],month,day));
 return results.includes('open')?'open':results.every(x=>x==='closed')?'closed':'unknown';
}
export function idahoMonthDay(now:Date):[number,number] {
 return localMonthDay(now,'America/Boise');
}
export function localMonthDay(now:Date,timeZone:string):[number,number] {
 const parts=new Intl.DateTimeFormat('en-US',{timeZone,month:'numeric',day:'numeric'}).formatToParts(now);
 return [Number(parts.find(p=>p.type==='month')?.value),Number(parts.find(p=>p.type==='day')?.value)];
}

/** Display each vehicle's own recurring schedule, including when the other class is open. */
export function mvumWindowNote(p:Record<string,unknown>,month:number,day:number){
 if(p.kind!=='fs_road'&&p.kind!=='fs_trail')return '';
 const lines:string[]=[];
 for(const [key,label] of [['passengervehicle','Passenger car'],['highclearancevehicle','High clearance'],['atv','ATV'],['motorcycle','Motorcycle']]){
  if(String(p[key]??'').toLowerCase()!=='open')continue;
  const dates=p[key+'_datesopen'];
  const status=mvumDateStatus(dates,month,day);
  if(status==='unknown'){
   lines.push(label+' · dates unconfirmed'+(typeof dates==='string'&&dates.trim()?' ('+dates+')':''));
   continue;
  }
  lines.push(label+' · '+(status==='open'?'within dates':'outside dates')+' ('+dates+')');
 }
 if(!lines.length)return '';
 if(String(p.highclearancevehicle).toLowerCase()==='open'&&String(p.passengervehicle).toLowerCase()!=='open')
  lines.unshift('Passenger car access is unconfirmed.');
 return ['Published motor vehicle dates · '+month+'/'+day,...lines].join('\n');
}

/** Put a closure ahead of the normal access label even if the X layer is hidden. */
export function mvumClosureLabel(p:Record<string,unknown>,month:number,day:number){
 if(p.kind!=='fs_road'&&p.kind!=='fs_trail')return '';
 const full=['passengervehicle','highclearancevehicle'];
 const isFull=p.kind==='fs_road'||full.some(k=>String(p[k]).toLowerCase()==='open');
 if(mvumVehicleStatus(p,isFull?full:['atv','motorcycle'],month,day)!=='closed')return '';
 return (isFull?'Full-size vehicles':'ATVs and motorcycles')+' · outside published dates on '+month+'/'+day;
}
