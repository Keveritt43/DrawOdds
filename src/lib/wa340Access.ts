import {mvumVehicleStatus} from './mvumSeason';

const wildlifeArea = 'https://wdfw.wa.gov/places-to-go/wildlife-areas/lt-murray-wildlife-area-unit';

export const wa340AccessPoints = [
 {name:'Watt Road / Joe Watt Canyon', coordinates:[-120.7366201751,47.0693570785] as [number,number],
  type:'Access point', agency:'WDFW', url:wildlifeArea,
  detail:'WDFW directions lead to the Watt Road access point. WDFW lists gravel parking in the Joe Watt Canyon area and winter entry restrictions around elk feeding sites.'},
 {name:'Elk Heights Sno-Park', coordinates:[-120.80227,47.1217971] as [number,number],
  type:'Parking', agency:'Washington State Parks', url:'https://parks.wa.gov/find-sno-parks/elk-heights-sno-park',
  detail:'State Parks lists 30 parking spaces. Check the current Sno-Park permit requirements and seasonal access.'},
 {name:'Taneum Sno-Park', coordinates:[-120.8538332,47.10533159] as [number,number],
  type:'Parking', agency:'Washington State Parks', url:'https://parks.wa.gov/find-sno-parks/taneum-sno-park',
  detail:'State Parks lists 25 parking spaces and a seasonal closure advisory. Check the agency page before using this approach.'},
 {name:'Manastash Sno-Park', coordinates:[-120.7879955,46.95948845] as [number,number],
  type:'Parking', agency:'Washington State Parks', url:'https://parks.wa.gov/find-sno-parks/manastash-sno-park',
  detail:'State Parks lists 15 roadside parking spaces on the county right-of-way. Check current Sno-Park permit requirements and seasonal access.'},
];

const localDate = new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'numeric',day:'numeric'});

export function wa340RoadStatus(p:Record<string,unknown>,layer:string,now=new Date()): string | undefined {
 switch(p.kind){
  case 'murray_green': return 'Green Dot route · motor vehicles allowed subject to posted and seasonal restrictions';
  case 'murray_public': return 'Public access road on the L.T. Murray map · street-legal vehicles';
  case 'murray_jeep': return 'Designated Green Dot Jeep trail · check vehicle and seasonal rules';
  case 'dnr_gate': return 'Agency-recorded gate or barrier · check posted access rules';
  case 'fs_access': case 'easement': case 'easement_line': return 'Recorded access easement · check permitted use';
  case 'green_2022': return 'Current vehicle access unverified · historical Green Dot record';
  case 'usgs_trail': return 'Motor vehicle access unverified · mapped trail';
 }
 if (p.ROAD_STATUS_LBL==='Closed' && p.ROAD_PUBLIC_ACCESS_LBL==='Year-Round')
  return 'Conflicting agency record · check posted vehicle access';
 if (p.ROAD_STATUS_LBL==='Closed') return 'Closed in DNR road records · check posted conditions';
 if (p.kind==='fs_road'||p.kind==='fs_trail') {
  const [month,day]=localDate.format(now).split('/').map(Number);
  const fullSize=layer==='road-confidence-WA-0';
  const status=mvumVehicleStatus(p,fullSize?['passengervehicle','highclearancevehicle']:['atv','motorcycle'],month,day);
  if(status==='closed')return 'Outside published vehicle open dates for this day';
  if(status==='open')return 'Within published vehicle open dates for this day · check current orders';
  if(fullSize)return 'Forest Service vehicle designation · check dates and current orders';
  if(layer==='wa-access-trail')return 'Forest Service trail · check permitted vehicle types and dates';
 }
 if(layer==='road-confidence-WA-0')return 'Public vehicle route in the agency inventory · check posted restrictions';
 if(layer==='road-confidence-WA-2')return 'Listed as private by the source · public access unverified';
 return 'Vehicle access unverified';
}
