import type {Map as RoadMap, PointLike} from 'maplibre-gl';

/** After a zoom, MapLibre can retain a symbol whose tile has already been
 * replaced. Retry the tap against underlying geometry, preserving layer order. */
export function roadHits(map:RoadMap,point:PointLike,layers?:string[]){
 try{
  return map.queryRenderedFeatures(point,layers?{layers}:undefined);
 }catch(error){
  if(!(error instanceof Error) || !error.message.includes('this._numberToString.length'))throw error;
  const ids=layers??map.getStyle().layers.map(layer=>layer.id);
  const geometry=ids.filter(id=>{
   const layer=map.getLayer(id);
   return layer && ['fill','line','circle','fill-extrusion'].includes(layer.type);
  });
  return geometry.length?map.queryRenderedFeatures(point,{layers:geometry}):[];
 }
}
