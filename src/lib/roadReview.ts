import overlaps from '../../data/mt-road-overlaps.json';

type Road = Record<string,unknown>;
const reviewed: Record<string,string[]> = overlaps;

export function ownershipWarning(state:string,p:Road){
 if(state!=='MT')return '';
 const match=reviewed[String(p.kind)+':'+String(p.source_id)];
 if(!match || match[0]!== (p.id??p.ROUTE_ID) || match[1]!== (p.name??p.ROUTE_NAME))return '';
 const authority=p.kind==='fs_road'?'Forest Service vehicle designation':'Montana DOT highway designation';
 return authority+' overlaps a private ownership record along part of this route. Check signs and stay on the designated road.';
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
