const forest='https://apps.fs.usda.gov/arcx/rest/services/EDW/';
const sources:Record<string,[string,string,string,string]>={
 idpr:['Idaho recreation route','https://services1.arcgis.com/CNPdEkvnGl65jCX8/arcgis/rest/services/Idaho_Recreation_Trails/FeatureServer/128',
  'GlobalID','GlobalID,ID,NAME,SYMBOL,JURISDICTION,Narrative,Season_Auto,Season_Jeep,Season_UTV,Season_ATV,Season_Motorcycle'],
 helena:['Lewis and Clark County road','https://helenamontanamaps.org/arcgisadp/rest/services/OpenData/ODRoads/MapServer/1',
  'GlobalID','GlobalID,FULLNAME,CLASS,STRT_ID,SURFACE'],
 fsright:['Forest Service right of way',forest+'EDW_RightofWay_01/MapServer/0',
  'surfacerightid','surfacerightid,righttype,localcaseid,expirationdate,rw_routeno,rw_jurisdiction'],
 fsrow:['Forest Service easement',forest+'EDW_MAPLandEasement_01/MapServer/0',
  'geometry_id','geometry_id,recording_number,restrictions,recording_location,agency_unit'],
 fswalk:['Forest Service trail record',forest+'EDW_TrailNFSPublish_01/MapServer/0',
  'trail_cn','trail_cn,trail_no,trail_type,trail_name,terra_motorized'],
};

export function gapAccessLinks(refs:string){
 const links:{title:string,url:string}[]=[];
 for(const ref of new Set(refs.split('|'))){
  const [key,id,extra]=ref.split('/');
  if(!Object.hasOwn(sources,key)||!id||extra!==undefined)continue;
  const [title,base,field,outFields]=sources[key];
  const value=key==='idpr'?'{'+id+'}':id;
  if(key==='fswalk'?!/^\d+(\.\d+)?$/.test(value):!/^\{[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\}$/i.test(value))continue;
  const query=new URLSearchParams({where:field+"='"+value+"'",outFields,returnGeometry:'false',f:'pjson'});
  links.push({title,url:base+'/query?'+query});
 }
 return links;
}
