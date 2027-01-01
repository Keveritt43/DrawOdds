const limits:Record<string,string>={
 private:'Private access reported. Ask for permission.',
 no:'Access reported prohibited.',
 permit:'Permit reported required.',
 destination:'Destination traffic only. Check before driving through.',
 customers:'Customers only.',delivery:'Deliveries only.',forestry:'Forestry use only.',
 agricultural:'Agricultural use only.',military:'Military use only.',emergency:'Emergency use only.',
 'agricultural;forestry':'Agriculture or forestry only.','forestry;agricultural':'Agriculture or forestry only.',
 conditional:'Access conditions reported. Check the rule and dates in the source.'
};

export function communityNote(p:Record<string,string>){
 const barrier=p.kind==='osm_barrier';
 const gap=p.kind==='osm_match';
 if(!(barrier||gap||p.kind==='osm_limit')||!/^\d+$/.test(p.source_id))return;
 const limit=Object.hasOwn(limits,p.limit)?limits[p.limit]:'';
 if(!barrier&&!gap&&!limit)return;
 const scope=p.motorcar||p['motorcar:conditional']?'Cars':p.motor_vehicle||p['motor_vehicle:conditional']?'Motor vehicles':
  p.vehicle||p['vehicle:conditional']?'Vehicles':'General access';
 const name=p.barrier==='yes'?'barrier':p.barrier?.replaceAll('_',' ');
 return {
  title:barrier?'Reported '+name:gap?'Community map at a road gap':'Reported road restriction',
  lines:[
   gap?(p.match==='bend'?'A mapped bend reaches both road ends.':'A mapped road follows this gap.')+' Through travel is unconfirmed.':'',
   p.locked==='yes'?'Reported locked. Check the gate before relying on this route.':'',
   limit?scope+' · '+limit:'',
   barrier&&!limit&&p.locked!=='yes'?'Current gate or barrier status unknown.':'',
   p.opening_hours||p.seasonal||Object.keys(p).some(k=>k.endsWith(':conditional'))?'Check the source for hours, seasons or exceptions.':'',
   '© OpenStreetMap contributors · Dec 31, 2026. Community reports can be incomplete or outdated.',
   'Ownership and permission are unconfirmed. Check agency rules and posted signs.'
  ],
  url:'https://www.openstreetmap.org/'+(barrier?'node':'way')+'/'+p.source_id
 };
}
