import schedule from '../../data/blm-road-rules.json';
import {mvumDateStatus} from './mvumSeason';

type Rule=typeof schedule[number];
export const blmColors={restricted:'#bf1634',hours:'#ae5700',check:'#ae5700',window:'#6438c4'};
type Status=keyof typeof blmColors;
type Summary={status:Status;title:string};

export function blmRuleStatus(rule:Rule,date:string):Summary{
 const {action,dates}=rule;
 const parsed=new Date(date+'T12:00:00Z');
 const valid=/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(parsed.getTime())&&parsed.toISOString().startsWith(date);
 const range=valid?mvumDateStatus(dates,parsed.getUTCMonth()+1,parsed.getUTCDate()):'unknown';
 const inside=range==='open';
 if(action==='stinking'){
  if(valid&&date>='2026-12-15'&&date<'2027-05-01')return {status:'restricted',title:'Stinking Springs · no human entry'};
  if(date==='2027-05-01')return {status:'restricted',title:'Check May 1 reopening time · OHV closure listed'};
 }
 if(action==='ohv'||action==='stinking')return {status:'restricted',title:'Off-highway vehicle closure listed'};
 if(action==='admin')return {status:'restricted',title:'Administrative use only'};
 if(action==='permit')return {status:'restricted',title:rule.mode==='NON_MOTO_SHARED'?'Motor vehicle authorization required · check e-bike exception':'Authorized or permitted vehicles only'};
 if(action==='retrieval')return {status:'restricted',title:'Game retrieval only · authorization required'+
  (range==='closed'?' · outside retrieval dates':'')};
 if(action==='entry'||action==='snow'&&dates){
  const entry=action==='entry';
  if(range==='unknown')return {status:'check',title:entry?'Check no-entry dates':'Check over-snow dates'};
  if(!inside)return {status:'check',title:entry?'Outside listed no-entry dates · verify access':'Outside listed over-snow dates · verify access'};
  if(date.slice(5)==='05-01')return {status:'hours',title:entry?'No entry until local sunrise':'Over-snow limits until local sunrise'};
  return entry?{status:'restricted',title:'No human entry'}:{status:'check',title:'Within listed over-snow dates · check designated routes'};
 }
 if(action==='snow')return {status:'check',title:'Check over-snow restrictions'};
 if(range!=='unknown'){
  if(action==='hours'&&inside)return {status:'hours',title:'Closure hours apply · check local time'};
  if(action==='open'&&inside&&rule.mode==='ALL_MOTO_VEH')
   return {status:'window',title:'Within published motor vehicle dates'};
  if(action==='open'&&!inside)return {status:'restricted',title:'Outside published motor vehicle dates'};
  if(action==='closed'&&inside)return {status:'restricted',title:'Within published closure dates'};
  if((action==='closed'||action==='hours')&&!inside)return {status:'check',title:'Outside listed closure · verify access'};
 }
 return {status:'check',title:'Check BLM restrictions'};
}

export function blmRuleNote(index:number,date:string){
 const rule=schedule[index];
 if(!rule)return;
 const status=blmRuleStatus(rule,date);
 const vehicle=rule.mode==='UNK'?'Full-size vehicle access is unconfirmed.':
  rule.mode==='MTC_ATV_SHARED'?'Motorcycle and ATV designation. Check width limits.':
  rule.mode==='NON_MOTO_SHARED'?'Check motorized use restrictions.':'';
 return {...status,notice:rule.action==='stinking'?stinkingNotice:undefined,lines:[rule.note,
  rule.action==='stinking'&&'The 2026–27 BLM notice lists Dec 15 through the May 1 reopening. Confirm boundaries and current orders.',
  rule.action==='ohv'&&rule.season&&'Check additional seasonal restrictions.',
  rule.action!=='ohv'&&rule.action!=='stinking'&&vehicle,
  rule.action==='snow'&&rule.dates&&!rule.season&&'The BLM note gives dates but its seasonal flag says no. Confirm locally.',
  rule.season&&!rule.dates&&rule.action==='permit'&&'Additional seasonal restrictions may apply.',
  'Confirm the exact route, current orders, signs and access across private land.'].filter(Boolean)};
}

export function blmRuleColors(date:string){
 return schedule.map(rule=>blmColors[blmRuleStatus(rule,date).status]);
}

export const stinkingNotice='https://www.blm.gov/press-release/stinking-springs-and-egin-areas-seasonal-winter-closure-provides-protection-and';

export function blmRuleLink(layer:number|'id',guid:string){
 if((layer!==0&&layer!==1&&layer!=='id')||!/^\{[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\}$/i.test(guid))return;
 const query=new URLSearchParams({where:"GlobalID='"+guid+"'",outFields:'GlobalID,ROUTE_PRMRY_NM,PLAN_OHV_ROUTE_DSGNTN,PLAN_ALLOW_MODE_TRNSPRT,PLAN_ACCESS_RSTRCT,PLAN_SEASON_RSTRCT_CODE,OHV_DSGNTN_LIM_EXPLAIN',returnGeometry:'false',f:'pjson'});
 const source=layer==='id'?
  'https://gis.blm.gov/idarcgis/rest/services/transportation/BLM_ID_Ground_Transportation_Linear_Features_GTLF/MapServer/0':
  'https://gis.blm.gov/arcgis/rest/services/transportation/BLM_Natl_GTLF_Public_Display/MapServer/'+layer;
 return source+'/query?'+query;
}
