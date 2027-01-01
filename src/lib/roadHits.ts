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

const accessSources=[
 'id-private-crossings','blm-travel-rules','regional-road-network','id49-access','mt-a620-access','wa-access-roads',
 'king-private-signs','road-facilities','wa-road-barriers',
 'community-roads','road-check-gates','road-check-crossings','road-check-gaps','road-check-observations','road-check-other-gaps','regional-forest-rights',
];

/** Keep the underlying unit or zone panel from covering the next access tap. */
export function isRoadTap(map:RoadMap,point:PointLike){
 return accessSources.some(id=>map.getSource(id)) &&
  roadHits(map,point).some(hit=>accessSources.includes(hit.source));
}
