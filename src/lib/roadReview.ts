import overlaps from '../../data/mt-road-overlaps.json';

type Road = Record<string,unknown>;
const reviewed: Record<string,string[]> = overlaps;

export function ownershipWarning(state:string,p:Road){
 if(state==='ID'){
  if(p.kind==='fs_road'&&[
   '70035:KEYSTONE GULCH',"70914:BILLY'S BRIDGE CAMPING AREA",'70172:BOULDERVIEW S H AREA',
  ].includes(p.id+':'+String(p.name))){
   return 'Blaine County maps a private driveway along part of this seasonal Forest Service route. Check signs before entering. Stay off private spurs.';
  }
  if(p.kind==='itd_road'){
   const key=p.LRI_Jurisdiction_Primary+':'+String(p.RouteID);
   if(key==='840:26005AOH000')return 'Ada County lists N Plano Ln as private. ITD calls it N Piano Ln. Confirm permission before driving.';
   if(key==='840:25716AOH000')return 'Ada County marks part of this alignment as private on E Plexi Dr. Verify where public travel ends.';
   if(key==='70:24338AOH000')return 'Blaine County marks part of Payne Rd as a private driveway. Verify where public travel ends.';
  }
 }
 if(state!=='MT')return '';
 const match=reviewed[String(p.kind)+':'+String(p.source_id)];
 if(!match || match[0]!== (p.id??p.ROUTE_ID) || match[1]!== (p.name??p.ROUTE_NAME))return '';
 const authority=p.kind==='fs_road'?'Forest Service vehicle designation':'Montana DOT highway designation';
 return authority+' overlaps a private ownership record along part of this route. Check signs and stay on the designated road.';
}

export function highwayQuery(p:Road){
 if(p.kind!=='itd_highway'||typeof p.RouteId!=='string'||!/^([A-Z0-9-]){1,40}$/i.test(p.RouteId))return null;
 return new URLSearchParams({where:"RouteId = '"+p.RouteId+"'",outFields:'*',returnGeometry:'false',f:'pjson'});
}

// MVUM object IDs change during republishes. A route number may repeat across
// forests, so limit the results to the vicinity of the tapped segment as well.
export function mvumRoadQuery(p:Road,point:{lng:number,lat:number}){
 if(p.kind!=='fs_road'||typeof p.id!=='string'||!p.id.trim()||
    !Number.isFinite(point.lng)||!Number.isFinite(point.lat))return null;
 const {lng,lat}=point;
 const radius=.005;
 const id=p.id.replaceAll("'","''");
 return new URLSearchParams({
  where:"id = '"+id+"'",
  geometry:[lng-radius,lat-radius,lng+radius,lat+radius].map(n=>n.toFixed(6)).join(','),
  geometryType:'esriGeometryEnvelope',inSR:'4326',spatialRel:'esriSpatialRelIntersects',
  outFields:'*',returnGeometry:'false',f:'pjson',
 });
}
