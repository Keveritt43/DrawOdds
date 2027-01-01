import {gapContext,contextLinks} from './gapContext';
import {gapAccessLinks} from './gapAccess';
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

const management:Record<string,string>={
 PRIVATE:'private',PVT:'private or unknown',BLM:'BLM',USFS:'Forest Service',ST:'state',STATE:'state',
 STATEPR:'state parks',STATEFG:'state wildlife',STATEOTH:'other state land',BOR:'Bureau of Reclamation',
 BIA:'Bureau of Indian Affairs',IR:'reservation',FWS:'Fish and Wildlife Service',UND:'undetermined',
 LU_DOI:'Interior Department',UNKNOWN:'unknown'
};

export function landNote(p:Record<string,string>){
 if(!p.landCodes)return '';
 if(p.landCodes==='NO_MATCH')return 'Land near the gap · no matching land record.';
 const names=p.landCodes.split('|').map(k=>Object.hasOwn(management,k)?management[k]:'unknown');
 return 'Land within 10 m of the gap · '+names.join(', ')+'. Land status alone doesn’t tell you who owns the road or who may drive it.';
}

function railLink(id:string){
 const params=new URLSearchParams({crossingid:id,'$select':'crossingid,statename,countyname,crossingtype,crossingposition,crossingpurpose,crossingclosed,revisiondate'});
 return 'https://data.transportation.gov/resource/m2f8-22s6.json?'+params;
}

export function gapLinks(p:Record<string,string>,point?:number[]){
 const records=[p.roadSourceIds,p.records,p.agencyRecords].filter(Boolean).join('|').split('|');
 // The Forest Service republishes object numbers. Use the reviewed segment IDs instead.
 const nearby=point&&Number.isFinite(point[0])&&Number.isFinite(point[1]);
 const links=recordLinks(records.filter(v=>!(p.ashlandRecord&&v.startsWith('mvum/'))&&
  !(nearby&&/^(closed|forest)\//.test(v))).join('|'));
 if(point&&nearby){
  // Account for MapLibre tile rounding around the sampled midpoint.
  const [x,y]=point;
  for(const key of ['closed','forest'] as const){
   if(!records.some(v=>v.startsWith(key+'/')))continue;
   const [title,base]=recordSources[key];
   const params=new URLSearchParams({where:'1=1',geometry:[x-.00024,y-.00016,x+.00024,y+.00016].map(n=>n.toFixed(7)).join(','),
    geometryType:'esriGeometryEnvelope',inSR:'4326',spatialRel:'esriSpatialRelIntersects',
    outFields:'*',returnGeometry:'false',f:'pjson'});
   links.push({title:title+' · near this gap',url:base+'/query?'+params});
  }
 }
 const segment=(guid:string,title:string,base:string,fields:string)=>{
  if(!/^\{[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\}$/i.test(guid))return;
  let where="GlobalID='"+guid+"'";
  // The national forest layers reissue even GlobalIDs. Keep the route and exact section together.
  const measures=p.forestMeasures?.split('|').find(v=>v.startsWith(guid+'/'));
  if(measures&&base.startsWith('https://apps.fs.usda.gov/')){
   const [,route,from,to,...extra]=measures.split('/');
   if(extra.length||![route,from,to].every(v=>/^\d+(\.\d+)?$/.test(v)))return;
   // ArcGIS publishes rounded mileposts. Exact float equality misses valid sections.
   const range=(v:string)=>(Number(v)-.0001).toFixed(4)+' AND '+(Number(v)+.0001).toFixed(4);
   where="rte_cn='"+route+"' AND bmp BETWEEN "+range(from)+" AND emp BETWEEN "+range(to);
   fields='rte_cn,bmp,emp,'+fields;
  }
  const params=new URLSearchParams({where,outFields:fields,returnGeometry:'false',f:'pjson'});
  links.push({title,url:base+'/query?'+params});
 };
 for(const [ids,title,url,fields] of [
  [p.endOwnerIds,'ITD · road end ownership',recordSources.itdOwner[1],'OBJECTID,RouteID,Ownership,FromMeasure,ToMeasure,ToDate'],
  [p.joinedOwner,'Idaho road ownership · adjoining records',recordSources.itdOwner[1],'OBJECTID,RouteID,Ownership,FromMeasure,ToMeasure,ToDate'],
  [p.endNameIds,'ITD · road names','https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/RoadNetwork_Other/MapServer/3','OBJECTID,RouteID,FullRoadName,FromMeasure,ToMeasure,ToDate'],
 ]){
  if(!ids||!/^\d+(,\d+)*$/.test(ids))continue;
  const query=new URLSearchParams({objectIds:ids,outFields:fields,returnGeometry:'false',f:'pjson'});
  links.push({title,url:url+'/query?'+query});
 }
 for(const value of (p.spanRefs||'').split('|')){
  const [kind,guid]=value.split('/');
  if(!guid||guid===p.dnrcRecord)continue;
  const source=spanSources[kind];
  if(source&&Object.hasOwn(spanSources,kind))segment(guid,source[0]+' · matching section',source[1],source[2]);
 }
 const context=contextLinks(p);
 links.push(...context.links);
 for(const [refs,label] of [[context.routeRefs.join('|'),'gap review'],[p.routeRefs,p.adjoiningNote?'adjoining section':'route record'],[p.approachRefs,'road end']]){
  const values=refs?.split('|')||[];
  for(const [i,value] of values.entries()){
   const [kind,id,extra]=value.split('/');
   if(!id||extra!==undefined)continue;
   const suffix=' · '+label+(values.length>1?' '+(i+1):'');
   if(Object.hasOwn(countySources,kind)||kind==='idown'){
    if(!/^\d+$/.test(id))continue;
    const [title,base,fields]=kind==='idown'?
     ['Idaho road ownership',recordSources.itdOwner[1],'OBJECTID,RouteID,Ownership,FromMeasure,ToMeasure,ToDate']:countySources[kind];
    const query=new URLSearchParams({objectIds:id,outFields:fields,returnGeometry:'false',f:'pjson'});
    links.push({title:title+suffix,url:base+'/query?'+query});
   }else if(Object.hasOwn(spanSources,kind)){
    const [title,base,fields]=spanSources[kind];
    segment(id,title+suffix,base,fields);
   }
  }
 }
 if(p.accessRefs)links.unshift(...gapAccessLinks(p.accessRefs));
 if(p.ashlandRecord)segment(p.ashlandRecord,'Forest Service vehicle map · '+p.ashlandRoute,recordSources.mvum[1],
  'id,name,jurisdiction,mvum_symbol_name,passengervehicle,highclearancevehicle,truck,districtname,globalid');
 if(p.dnrcRecord)segment(p.dnrcRecord,'Montana motorized closure · '+p.dnrcRoute,
  'https://gis.dnrc.mt.gov/arcgis/rest/services/DNRALL/Statewide_Roads/FeatureServer/2',
  'RoadName2,CommonName,Status,Source,GlobalID');
 if(p.bridge)links.push({title:'2026 National Bridge Inventory · '+p.bridge,url:'https://www.fhwa.dot.gov/bridge/nbi/nbi_data_2026.cfm'});
 if(p.crossing)links.push({title:'Federal rail crossing · '+p.crossing,url:railLink(p.crossing)});
 if(p.msdiId)links.push({title:'Montana State Library · road data',url:'https://msl.mt.gov/geoinfo/msdi/transportation/'});
 const id=p.landSource==='ID';
 if((id||p.landSource==='MT'||p.landSource==='BLM')&&/^\d+(,\d+)*$/.test(p.landIds)){
  const base=id?'https://gis1.idl.idaho.gov/arcgis/rest/services/Portal/Idaho_Surface_Management_Agency/MapServer/0':
   'https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer/1';
  const params=new URLSearchParams({objectIds:p.landIds,outFields:id?'OBJECTID,MGMT_AGNCY':'OBJECTID,ADMIN_AGENCY_CODE',returnGeometry:'false',f:'pjson'});
  links.push({title:id?'Idaho Lands · nearby land':'BLM · nearby land',url:base+'/query?'+params});
 }
 return [...new Map(links.map(link=>[link.url,link])).values()];
}

export function reviewNote(p:Record<string,string>,date:string){
 if(p.kind==='fra'&&/^[A-Z0-9]{7}$/.test(p.crossing)&&['Public','Private'].includes(p.classification)){
  return {title:p.classification+' railroad crossing · '+p.crossing,lines:[
   p.county+' County · Federal Railroad Administration',
   p.classification==='Private'?'The crossing is listed as private. Confirm permission before crossing.':'The public designation applies only to this crossing. Check access on both sides.',
   'Check signs and current conditions. This record does not show whether the crossing is open today.'
  ],url:railLink(p.crossing)};
 }
 if(p.kind==='mt_observation'&&/^\d+$/.test(p.source_id)){
  const query=new URLSearchParams({objectIds:p.source_id,outFields:'COUNTY,STATUS,REJ_REASON,REJ_REASON_2,REJ_YEAR',returnGeometry:'false',f:'pjson'});
  return {
   title:'Montana DOT field note · '+p.year,
   lines:[p.county&&p.county+' County',p.reason,
    'Recorded during a road mileage review. Conditions may have changed. Check signs and confirm access before driving.'],
   url:'https://gis.mtmdt.us/server/rest/services/MDTGIS/Fuel_Tax/MapServer/0/query?'+query
  };
 }
 if(p.kind==='gap')return {
  title:'Check the connection · '+p.county+' County',
  lines:[
   p.endNames||p.route,
   p.partial?'A newly mapped road crosses or reaches part of this earlier gap. A through route is unconfirmed.':
   'Mapped public vehicle routes end about '+Math.round(Number(p.meters)*3.28084)+' ft apart'+(p.otherGap?'':' near public land')+'. A through road may not exist.',
   ...gapContext(p,management),
   p.roadReview?'':p.bend||p.recBend?'A curved route on an agency map reaches both ends. Through travel is unconfirmed.':
   p.spanMatch||p.recStraight?'A mapped line follows the gap. This does not confirm a right to drive through.':
    p.landSource&&'No single line in the reviewed agency records matched the full gap. A road may still exist.',
   p.recNote,
   p.trailNote,
   p.forestRight,
   p.easementNote,
   p.easementNote&&p.forestRight&&'These two records may describe the same right of way.',
   (p.forestRight||p.easementNote)&&'Check the recorded terms. The mapped area alone cannot confirm a public right to drive.',
   p.countyStatus,
   p.bendNote,
   p.adjoiningNote,
   p.spanDetails,
   p.approaches&&'At the road ends only',
   ...(p.approaches?.split('\n')??[]),
   p.classification&&'A nearby railroad crossing is listed as '+p.classification.toLowerCase()+'. This applies only at the crossing.',
   p.bridge&&'Nearby bridge on a matching route · '+p.bridgeRoad+'. Check posted limits.',
   (p.roadOwner||p.checkOwner)&&'Road owner on a matching map line · '+(p.roadOwner||p.checkOwner),
   p.endOwners&&((p.checkOwner?'ITD ownership at the road ends':'ITD ownership at the road ends only')+'\n'+p.endOwners),
   p.roadEvidence,
   p.ashlandRecord&&('The Forest Service lists county jurisdiction '+(p.countySpan?'along this gap':'near this gap')+
    ' on route '+p.ashlandRoute+'. The map symbol shows year-round highway vehicles, but the passenger and truck fields are blank.'),
   p.landSource&&!p.roadOwner&&!p.checkOwner&&'Road ownership across the gap remains unconfirmed.',
   p.private&&(p.censusOnly?'A nearby road has a Census private code. Confirm its status with the county.':'A listed private road is nearby. Confirm permission before driving.'),
   p.private&&p.privateNames&&'Nearby road · '+p.privateNames,
   p.rights&&!p.easementNote&&'An access record is nearby. Check its boundaries and vehicle terms.',
   p.gates&&'A gate or barrier is mapped nearby.',
   p.observation&&'Nearby Montana DOT note · '+p.observation+'. Conditions may have changed.',
   p.dnrcRecord?('Montana lists a motorized closure '+(p.closureSpan?'along the gap':'nearby')+' on route '+p.dnrcRoute+
    '. Check with the county and Ashland Ranger District before driving.'):
   p.travelConflict?'Forest Service map symbols indicate highway vehicles, but Montana lists a motorized closure nearby. Check with the ranger district before driving.':
    p.motorClosure?'Montana lists a motorized closure nearby. Check the exact limits.':
    p.restrictions&&'Check nearby vehicle restrictions.',
   p.blmClosed&&!p.spanDetails?.includes('Idaho BLM shows an off-highway')&&'The Idaho BLM inventory shows an off-highway vehicle closure near the midpoint. The responsible agency is outside BLM or unknown. Confirm the restriction before driving.',
   p.forestAdmin?'The Forest Service lists administrative use near the midpoint. Do not assume public vehicle access.':
    p.forestClosedList?'A nearby section appears in the Forest Service closed-road inventory. Check the current motor vehicle use map and orders.':
    p.forestReview&&'The Forest Service inventory shows a road here. Check current vehicle designations before driving.',
   p.smallTrail&&'A smaller motorized trail is mapped here. Full-size vehicle access is unconfirmed.',
   landNote(p),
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
 itdOwner:['Idaho road ownership','https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/HPMS/MapServer/12'],
 itdType:['Idaho roadway type','https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/HPMS/MapServer/5'],
 fhwa:['Federal highway inventory','https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/HPMS_National_2024_FullJoin_FHWA/FeatureServer/0'],
 mdt:['Montana DOT road','https://gis.mtmdt.us/server/rest/services/MDTGIS/MT_Statewide_Routes/MapServer/0'],
 mvum:['Forest Service vehicle map','https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/4'],
 blm:['Idaho BLM route','https://gis.blm.gov/idarcgis/rest/services/transportation/BLM_ID_Ground_Transportation_Linear_Features_GTLF/MapServer/0'],
 forest:['Forest Service road','https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RoadBasic_01/MapServer/0'],
 closed:['Forest Service closed-road inventory','https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RoadBasic_01/MapServer/1'],
 fs_access:['Forest Service easement','https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MAPLandEasement_01/MapServer/0'],
 easement_line:['BLM access line','https://gis.blm.gov/natlprograms/rest/services/recreation/BLM_Natl_MapLand/MapServer/0'],
 easement_area:['BLM access area','https://gis.blm.gov/natlprograms/rest/services/recreation/BLM_Natl_MapLand/MapServer/1'],
 mt_trust:['Montana trust tract','https://gis.dnrc.mt.gov/arcgis/rest/services/TLMD/AccessMap/MapServer/1'],
 id_timber_area:['Idaho timber agreement','https://gisportal-idfg.idaho.gov/hosting/rest/services/Access/Large_Tracts_Access_Agreements/MapServer/1'],
 id_legacy:['Idaho Forest Legacy','https://gisportal-idfg.idaho.gov/hosting/rest/services/Access/Access/MapServer/4'],
};

const countySources:Record<string,[string,string,string]>={
 flathead:['Flathead County','https://maps.flathead.mt.gov/server/rest/services/IMA/Transportation/MapServer/7','OBJECTID,FullRdName,Designation,Class'],
 missoula:['Missoula County','https://gis.missoulacounty.us/arcgis/rest/services/Base/Base/MapServer/21','objectid,fullroadname,access,jurisdiction,roadclass,county,status'],
};

const forestFields='globalid,id,name,openforuseto,route_status,oper_maint_level,jurisdiction';
const spanSources:Record<string,[string,string,string]>={
 mvum:['Forest Service vehicle map',recordSources.mvum[1],'globalid,id,name,jurisdiction,routestatus,passengervehicle,passengervehicle_datesopen,highclearancevehicle,highclearancevehicle_datesopen'],
 usfs:['Forest Service inventory',recordSources.forest[1],forestFields],
 closed:['Forest Service closed-road inventory',recordSources.closed[1],forestFields],
 dnrc:['Montana DNRC','https://gis.dnrc.mt.gov/arcgis/rest/services/DNRALL/Statewide_Roads/FeatureServer/2',
  'GlobalID,RoadName,RoadName2,CommonName,Status,System,Jurisdict,OpenForUseTo,Source'],
 mdt:['Montana DOT',recordSources.mdt[1],'GlobalID,ROUTE_ID,ROUTE_NAME,SYSTEM,SEASONAL,COUNTY,SURF_TYPE'],
 blm:['Idaho BLM',recordSources.blm[1],'GlobalID,ROUTE_PLAN_ID,PLAN_ASSET_CLASS,PLAN_ROUTE_DSGNTN_AUTH,PLAN_OHV_ROUTE_DSGNTN,PLAN_ALLOW_MODE_TRNSPRT,PLAN_ACCESS_RSTRCT'],
 trail:['Forest Service trail','https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/2','globalid,id,name,atv,motorcycle,passengervehicle,highclearancevehicle'],
};

export function recordLinks(records:string){
 return records.split('|').flatMap(value=>{
  const m=/^(\w+)\/(\d+)$/.exec(value);
  if(!m||!Object.hasOwn(recordSources,m[1]))return [];
  const [title,url]=recordSources[m[1]];
  return [{title:title+' · '+m[2],url:url+'/query?objectIds='+m[2]+'&outFields=*&returnGeometry=false&f=pjson'}];
 });
}
