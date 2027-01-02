type RecordProps = Record<string,unknown>;

const owners:Record<string,string> = {
 '2':'County', '4':'City', '68':'Bureau of Land Management', '69':'Bureau of Reclamation',
};

export const mtRoadKinds=['mt_county_hpms','mt_blm_hpms','mt_bor_hpms','mt_refuge'];

export function mtRoadNote(p:RecordProps){
 if(!mtRoadKinds.includes(String(p.kind)))return '';
 if(p.kind==='mt_refuge'){
  const about=[p.refuge,p.surface&&String(p.surface)+' surface'].filter(Boolean).join(' · ');
  const warning=p.caution==='seasonal'?'The refuge map shows a seasonal closure on this route. Check which section is closed from Aug 28 through Mar 1.':
   p.caution==='bridge'?'FWS reported the Duval Bridge closed. Confirm the detour and bridge status before using Route 101.':
   p.caution==='impassable'?'The FWS survey reported an impassable approach. Confirm current access.':
   p.accessClass===0?'FWS lists this road for public use. Check current closures, signs and road conditions.':'Check with the refuge before driving.';
  return [about,warning,p.caution!=='impassable'&&p.survey].filter(Boolean).join('\n');
 }
 const owner=owners[String(p.agency)];
 if(!owner||p.accessClass!==0||!p.mdtIds||!p.travelIds)return 'Check vehicle access before driving.';
 return owner+' ownership in the 2024 federal highway inventory. Montana DOT maps travel lanes and counts this section toward public travel mileage. Check gates and current closures.'+
  (p.clipped?' The verified line stops short of a Block Management restriction.':'');
}

export function mtRoadLinks(p:RecordProps){
 const links:{title:string,url:string}[]=[];
 if(!mtRoadKinds.includes(String(p.kind)))return links;
 if(p.kind==='mt_refuge'){
  const bowdoin=p.refuge==='Bowdoin National Wildlife Refuge';
  links.push({title:'Current refuge rules',url:'https://www.fws.gov/locations/'+(bowdoin?'bowdoin':'charles-m-russell')+'-national-wildlife-refuge/rules-and-policies'});
  if(!bowdoin)links.push({title:'Refuge road map (PDF)',url:'https://www.fws.gov/sites/default/files/documents/2024-03/2024-cmr-guide-map.pdf'});
  if(p.caution==='bridge')links.push({title:'Duval Bridge notice',url:'https://www.fws.gov/press-release/2024-08/duval-bridge-closure'});
 }else{
  for(const [ids,layer,title] of [
   [String(p.mdtIds),'MT_Statewide_Routes/MapServer/0','MDT road inventory'],
   [String(p.travelIds),'Fuel_Tax/MapServer/3','MDT travel mileage'],
  ]){
   if(!/^\d+(,\d+)*$/.test(ids))continue;
   const params=new URLSearchParams({objectIds:ids,outFields:'ROUTE_ID,ROUTE_NAME,THRU_LANES,SURF_TYPE',returnGeometry:'false',f:'pjson'});
   links.push({title,url:'https://gis.mtmdt.us/server/rest/services/MDTGIS/'+layer+'/query?'+params});
  }
 }
 return links;
}
