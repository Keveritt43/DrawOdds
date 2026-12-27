/** Date-only selections are evaluated at noon Mountain standard time.
 * This also keeps the selected calendar day throughout the western states. */
export function selectedRoadDate(value:string, now:Date): Date {
 if(!/^\d{4}-\d\d-\d\d$/.test(value))return now;
 const date=new Date(value+'T19:00:00Z');
 return Number.isFinite(date.getTime())&&date.toISOString().startsWith(value)?date:now;
}

export function roadCalendarDay(date:Date,zone:string){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 return ['year','month','day'].map(type=>parts.find(part=>part.type===type)?.value).join('-');
}
