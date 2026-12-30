import districts from '../../data/id-road-jurisdictions.json';

type Props = Record<string, unknown>;
export function privateRoadNote(p:Props) {
 if(p.kind==='boundary_private')return 'Boundary County lists this road as private. Confirm permission before driving.';
 if(p.kind==='dnrc_private')return 'Montana DNRC lists a private road under private jurisdiction. Check for permission or a public right of way before driving.';
 if(p.kind==='msdi_private')return 'Montana State Library lists this road as private. Confirm permission before driving.';
 if(p.kind==='mt_private')return 'Montana lists private road ownership. Confirm permission before driving.';
 return '';
}
export function hpmsNote(p:Props) {
 if (p.kind!=='hpms_local' && p.kind!=='hpms_state') return '';
 const owner=['','State','County','Town','City'][Number(p.agency)];
 if (!owner || ![1,2].includes(Number(p.facility))) return '';
 return owner+' highway agency · '+(Number(p.facility)===1?'one-way':'two-way')+' public road in the 2024 federal highway inventory. Follow posted direction and closures.';
}
const agencies: Record<string,string> = districts;
// ITD Local Road Inventory surface domain and road surface map legend.
const surfaces: Record<string,string> = {
 '1':'Earth', '2':'Oil or asphalt-treated gravel', '3':'Road or cold-mix asphalt',
 '4':'Hot-mix asphalt', '5':'Gravel', '6':'Other surface',
};
export function districtNote(p:Props) {
 if(p.kind==='achd_pave')return 'Ada County Highway District maintains this road and maps the right of way as open highway. Check posted restrictions.';
 if ((p.kind==='itd_hpms'||p.kind==='itd_extra') && Number(p.Ownership)===25 && Number(p.FacilityType)===2 && [3,4,5,6].includes(Number(p.FunctionalClass))) {
  const road=Number(p.FunctionalClass)===6?'minor collector':Number(p.FunctionalClass)===5?'major collector':'arterial';
  return 'ITD lists a local agency as owner and maps this two-way '+road+' ('+p.RouteID+'). Check posted restrictions.';
 }
 if (p.kind !== 'itd_road') return '';
 const agency=agencies[String(p.LRI_Jurisdiction_Primary)];
 const condition=p.RoadStatus===1?'Improved':p.RoadStatus===0?'Unimproved':'';
 const surface=surfaces[String(p.SurfaceType)];
 const special=p.RouteID==='22081AOH000' && p.LRI_Jurisdiction_Primary===90 && p.itdName==='Private Dr'
  ? 'The road is named Private Drive. Bonner County lists county ownership and maintenance.' : '';
 return [[agency || 'Local jurisdiction unknown',p.IsLRI===1?'Idaho local road inventory':'Local inventory status unconfirmed'].join(' · '),
  [surface,condition].filter(Boolean).join(' · '),special].filter(Boolean).join('\n');
}

// Each note follows the specific edition of the FWP property map linked in the popup.
const stimson='Use open public roads only. Stay out from behind gates, barriers and restriction signs, even if a gate is open.';
const spp='Get season-long permission before entry and display the required vehicle hang tag. Drive only on open public roads. Check the map for hunting restrictions.';
const rules:Record<string,string>={
 'region1/maps/15_stimson_2026.pdf':stimson,
 'region2/maps/102_stimson_lumber_co_2026.pdf':stimson,
 'region1/maps/103_greendiamond_2026.pdf':'No off-road driving. An open gate alone is insufficient. Beyond a gate, look for an open designation or a seasonal sticker valid today.',
 'region1/maps/100_sppmt_north_2026.pdf':'Get written permission, notify ranch staff before each visit and display permission on the dashboard. Drive only on open public roads.',
 'region1/maps/104_spp_ashleylake_2026.pdf':spp,
 'region1/maps/105_spp_mcginnis_2026.pdf':spp,
};

export function timberNote(p:Props) {
 const url=String(p.PDFMAP??'');
 const base='https://fwp.mt.gov/binaries/content/assets/fwp/gisresources/hunting/hunteraccess/blockman/';
 if(!url.startsWith(base))return '';
 const rule=rules[url.slice(base.length)];
 return rule ? String(p.BMANAME)+' · 2026 property rules\n'+rule : '';
}

export function vehicleNote(p:Props) {
 if (!['blm_public_road','blm_limited_road','blm_road','id_blm_full'].includes(String(p.kind)))return '';
 const access=String(p.PLAN_ACCESS_RSTRCT??'').toUpperCase();
 if(access==='ADMIN ONLY')return 'BLM · administrative use only.';
 if(access==='AUTHORIZED/PERMITTED USER ONLY')return 'BLM · authorization or a permit is required.';
 if(p.kind==='blm_limited_road')return 'BLM limits vehicle use. Check the route designation and dates before driving.';
 if(p.PLAN_ALLOW_MODE_TRNSPRT==='UNK'||!p.PLAN_ALLOW_MODE_TRNSPRT)return 'Full-size vehicle access unconfirmed. The OHV designation does not specify a vehicle type.';
 return '';
}

export function blockManagementNote(p:Props, now=new Date()) {
 if (!String(p.kind).startsWith('bma_')) return '';
 const match=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(p.ENDDATE));
 const type=String(p.PTYPE);
 const permission=type==='1'?'Type 1 · Follow the property’s sign-in and permission rules.':
  type==='2'?'Type 2 · Get permission from the landowner or FWP.':'Check the property permission rules.';
 if(!match)return permission;
 const [,m,d,y]=match;
 const end=new Date(Date.UTC(+y,+m-1,+d));
 if(end.getUTCMonth()+1!==+m||end.getUTCDate()!==+d)return permission;
 const local=new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',month:'numeric',day:'numeric',year:'numeric'}).formatToParts(now);
 const part=(key:string)=>Number(local.find(p=>p.type===key)?.value);
 const today=Date.UTC(part('year'),part('month')-1,part('day'));
 return today>end.getTime() ? 'FWP record ended '+p.ENDDATE+'. Confirm renewed permission before entry.' :
  permission+' FWP lists an end date of '+p.ENDDATE+'. Check season dates separately.';
}
export const owyheeNotice='https://owyheecounty.net/wp-content/uploads/2026/12/2026-ROAD-CLOSURE-PUBLIC-NOTICE.pdf';
export const owyheeRoads='https://owyheecounty.net/road-bridge/';
export const owyheeUnits=['40','41','42'];
export function owyheeInventory(p:Props) {
 return p.kind==='itd_road'&&String(p.LRI_Jurisdiction_Primary)==='370';
}

// ITD republishes object IDs. A route can include several inventory sections.
export function itdQuery(route:unknown,district:unknown) {
 if(typeof route!=='string'||!/^[A-Za-z0-9_-]+$/.test(route))return null;
 const clause=/^[1-9]\d*$/.test(String(district))?' AND LRI_Jurisdiction_Primary='+district:'';
 return new URLSearchParams({where:"RouteID='"+route+"'"+clause,outFields:'*',returnGeometry:'false',f:'pjson'});
}

const accessContext = {
 fs_access: ['Forest Service easement','Check the recorded terms for permitted travel.'],
 easement_area: ['BLM access area','The agreement may limit where and how you can travel.'],
 easement_line: ['BLM access line','Check permitted uses and the exact extent of the grant.'],
 mt_trust: ['Montana trust tract','The tract has recorded access. The boundary does not identify a vehicle route.'],
 id_legacy: ['Forest Legacy area','A conservation easement alone does not establish public access.'],
 id_timber_area: ['Timber agreement','Use only routes allowed by the current agreement.'],
} as const;

export function accessOverlaps(primary:Props, hits:Props[]){
 const rows=new Map<string,{title:string,note:string,reference:string,record:Props}>();
 for(const p of hits){
  const kind=String(p.kind);
  const privateListing=primary.accessClass===0&&p.accessClass===2;
  if((!privateListing&&!Object.hasOwn(accessContext,kind))||p.source_id==null)continue;
  const id=kind+'/'+p.source_id;
  if(id===primary.kind+'/'+primary.source_id||rows.has(id))continue;
  const [title,note]=privateListing
   ? ['Listed private road',String(p.countySource||p.name||p.FULLNAME||'Check the road source and signs.')]
   : accessContext[kind as keyof typeof accessContext];
  const value=String(p.RECORDING_NUMBER??p.DocNo??'').trim();
  const reference=value.length<=60&&/\d/.test(value)?value:'';
  rows.set(id,{title,note,reference,record:p});
 }
 return [...rows.values()];
}
