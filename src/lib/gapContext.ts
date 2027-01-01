import community from '../../public/community-roads/gap-index.json';
import {gapAccessLinks} from './gapAccess';

const ways:Record<string,string>=community.ways;
export const communityGapKeys=Object.keys(ways);

function way(p:Record<string,string>){
 return Object.hasOwn(ways,p.reviewKey)?ways[p.reviewKey]:'';
}

export function gapContext(p:Record<string,string>,names:Record<string,string>){
 if(!p.roadReview)return [];
 const matched=p.roadReview==='match';
 const possible=p.roadReview==='possible';
 const distance=Math.ceil(Number(p.checkError)*3.28084);
 const count=Number(p.checkPieces);
 const land=p.landSamples.split('|').map(v=>v.split('/').map(k=>
   k==='NO_MATCH'?'no record':Object.hasOwn(names,k)?names[k]:'unknown').join(' or '));
 return [
  matched?((count>1?'Adjoining road sections match this gap.':'Another agency map shows a road across this gap.')+' Through travel is unconfirmed.'):
  possible?'Possible bend nearby. The mapped road misses the closer alignment required for a match.':
  p.roadReview==='break'?'No road line found within 33 ft of the middle half of the straight gap in this review.':
   'A road line comes within 33 ft of the middle half of the gap. A through route is unconfirmed.',
  p.endPair&&'Two separate road ends appear on this map · '+p.endPair+'. This alone cannot prove a dead end.',
  p.checkSource&&p.checkSource+' · '+count+(count===1?' section':' sections')+' · about '+Math.round(Number(p.checkLength)*3.28084)+
    ' ft along the map line. It comes within '+Math.max(1,distance)+' ft of both road ends.',
  p.checkCaution,
  p.checkCrossing&&'The straight gap intersects a mapped feature · '+p.checkCrossing+'. Check for a legal, passable crossing. The actual road may run elsewhere.',
  p.streamMissing&&'The extra USGS stream check was unavailable here. Check current crossing conditions.',
  way(p)&&'A community map shows a road here. Through travel is unconfirmed. © OpenStreetMap contributors · Dec 31, 2026.',
  'Land at ¼, ½ and ¾ of the straight gap · '+land.join(' → ')+'. These samples cannot establish who owns the road or who may drive it.',
 ];
}

const carto='https://carto.nationalmap.gov/arcgis/rest/services/transportation/MapServer/';
const hydro='https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/';
const mapLayers:Record<string,[string,string]>={
 local:['USGS local road',carto+'32'],four:['USGS four-wheel-drive road',carto+'35'],
 rail:['USGS rail line',carto+'38'],river:['USGS river area',hydro+'9'],
 stream:['USGS stream',hydro+'6'],water:['USGS water body',hydro+'12']
};

export function contextLinks(p:Record<string,string>){
 const links:{title:string,url:string}[]=[];
 const routeRefs:string[]=[];
 for(const ref of new Set([p.checkRefs,p.crossingRefs].filter(Boolean).join('|').split('|'))){
  const [key,id,tlid,extra]=ref.split('/');
  if(!id||extra!==undefined)continue;
  if(key==='edges'){
   if(/^\d{5}$/.test(id)&&/^\d+$/.test(tlid))links.push({title:'2025 Census line '+tlid+' · county ZIP',
    url:'https://www2.census.gov/geo/tiger/TIGER2025/EDGES/tl_2025_'+id+'_edges.zip'});
   continue;
  }
  if(['river','stream','water'].includes(key)){
   if(!/^\d+$/.test(id)||!/^\d+$/.test(tlid))continue;
   const [title,url]=mapLayers[key];
   const query=new URLSearchParams({objectIds:tlid,returnGeometry:'false',f:'pjson',
    outFields:'OBJECTID,PERMANENT_IDENTIFIER,GNIS_NAME,FTYPE,FCODE'});
   links.push({title:title+' · verify ID '+id,url:url+'/query?'+query});
   continue;
  }
  if(tlid!==undefined)continue;
  if(['helena','idpr'].includes(key))links.push(...gapAccessLinks(ref));
  else if(Object.hasOwn(mapLayers,key)){
   const [title,url]=mapLayers[key];
   if(!/^\{?[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\}?$/i.test(id))continue;
   const query=new URLSearchParams({where:"permanent_identifier='"+id+"'",returnGeometry:'false',f:'pjson',
    outFields:'permanent_identifier,source_datadesc,source_originator'});
   links.push({title,url:url+'/query?'+query});
  }else routeRefs.push(ref);
 }
 if(way(p)){
  links.push({title:'OpenStreetMap · community road',url:'https://www.openstreetmap.org/way/'+way(p)},
    {title:'© OpenStreetMap contributors · ODbL',url:community.sources.copyright});
 }
 return {links,routeRefs};
}
