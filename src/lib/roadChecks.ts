import inventory from '../../data/road-review-sources.json';

const months='January February March April May June July August September October November December'.split(' ');

export function gateWindow(schedule:string,date:string){
 if(/^year round$/i.test(schedule))return 'Year-round closure listed';
 if(!/^\d{4}-\d\d-\d\d$/.test(date))return '';
 const range=/^(\w+) (\d+) - (\w+) (\d+)$/.exec(schedule);
 if(!range)return '';
 const md=(month:string,day:string)=>(months.indexOf(month)+1)*100+Number(day);
 const start=md(range[1],range[2]),end=md(range[3],range[4]);
 if(start<100||end<100)return '';
 const day=Number(date.slice(5).replace('-',''));
 const inside=start<=end?day>=start&&day<=end:day>=start||day<=end;
 return inside?'Travel date falls within the listed closure':'Travel date falls outside the listed closure. Confirm access.';
}

export function reviewNote(p:Record<string,string>,date:string){
 if(p.kind==='gap')return {
  title:'Check the connection · '+p.county+' County',
  lines:[
   'Mapped public vehicle routes end about '+Math.round(Number(p.meters)*3.28084)+' ft apart near public land. A through road may not exist.',
   p.private&&(p.censusOnly?'A nearby road has a Census private code. Confirm its status with the county.':'A listed private road is nearby. Confirm permission before driving.'),
   p.private&&p.privateNames&&'Nearby road · '+p.privateNames,
   p.rights&&'An access record is nearby. Check its boundaries and vehicle terms.',
   p.gates&&'A gate or barrier is mapped nearby.',
   p.restrictions&&'Check nearby vehicle restrictions.',
   'This point marks the middle of a map gap. Confirm the route with the county or land manager before driving.',
  ],url:''
 };
 const spec=inventory[p.kind as keyof typeof inventory];
 if(!spec?.point||!/^\d+$/.test(p.source_id))return;
 const fields=new URLSearchParams({objectIds:p.source_id,outFields:spec.fields,returnGeometry:'false',f:'pjson'});
 return {
  title:spec.agency+' · gate record',
  lines:[
   p.GATE_NAME||p.Gate_Name||p.OrgName,
   p.Road_ID&&'Road '+p.Road_ID,
   p.REASON,p.SEAS_CLOSURE&&'Listed closure · '+p.SEAS_CLOSURE,
   gateWindow(p.SEAS_CLOSURE||'',date),
   p.Locked&&'County listing · '+p.Locked,
   p.Seasonal_Use&&'Agency use listing · '+p.Seasonal_Use,
   p.Gate_Type,p.Public_Use,p.Acc_Type,
   'Inventory only. Lock status can change. Check signs and current agency orders.',
  ],url:spec.url+'/query?'+fields
 };
}

const recordSources:Record<string,[string,string]>={
 fs_access:['Forest Service easement','https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MAPLandEasement_01/MapServer/0'],
 easement_line:['BLM access line','https://gis.blm.gov/natlprograms/rest/services/recreation/BLM_Natl_MapLand/MapServer/0'],
 easement_area:['BLM access area','https://gis.blm.gov/natlprograms/rest/services/recreation/BLM_Natl_MapLand/MapServer/1'],
 mt_trust:['Montana trust tract','https://gis.dnrc.mt.gov/arcgis/rest/services/TLMD/AccessMap/MapServer/1'],
 id_timber_area:['Idaho timber agreement','https://gisportal-idfg.idaho.gov/hosting/rest/services/Access/Large_Tracts_Access_Agreements/MapServer/1'],
 id_legacy:['Idaho Forest Legacy','https://gisportal-idfg.idaho.gov/hosting/rest/services/Access/Access/MapServer/4'],
};

export function recordLinks(records:string){
 return records.split('|').flatMap(value=>{
  const m=/^(\w+)\/(\d+)$/.exec(value);
  if(!m||!Object.hasOwn(recordSources,m[1]))return [];
  const [title,url]=recordSources[m[1]];
  return [{title:title+' · '+m[2],url:url+'/query?objectIds='+m[2]+'&outFields=*&returnGeometry=false&f=pjson'}];
 });
}
