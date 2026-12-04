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
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Boise',month:'numeric',day:'numeric'}).formatToParts(now);
 return [Number(parts.find(p=>p.type==='month')?.value),Number(parts.find(p=>p.type==='day')?.value)];
}
