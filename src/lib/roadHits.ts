import type {Map as RoadMap, PointLike} from 'maplibre-gl';

/** After a zoom, MapLibre can retain a symbol whose tile has already been
 * replaced. Retry the tap against underlying geometry, preserving layer order. */
function query(map:RoadMap,point:PointLike|[PointLike,PointLike],layers?:string[]){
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

// Only broaden the target for road lines. Never pull in a nearby gate, point or property.
const routeLayer=(id:string)=>id.startsWith('road-confidence-')||id==='regional-access-routes'||
 ['mt620-bma-access','mt620-bma-retrieval','mt620-bma-closed'].includes(id);

function nearbyRoads(map:RoadMap,point:PointLike,layers:string[]){
 const roads=layers.filter(routeLayer);
 if(!roads.length)return [];
 const [x,y]=Array.isArray(point)?point:[point.x,point.y];
 return query(map,[[x-3,y-3],[x+3,y+3]],roads);
}

// Several inventories can draw the same gray road. Prefer explicit refuge
// warnings within that layer without displacing a gate or property rule.
function prioritizeWarning(hits:ReturnType<typeof query>){
 const layer=hits[0]?.layer?.id;
 if(layer!=='road-confidence-MT-1')return hits;
 const i=hits.findIndex(hit=>hit.layer.id===layer&&hit.properties.kind==='mt_refuge'&&hit.properties.caution);
 return i>0?[hits[i],...hits.slice(0,i),...hits.slice(i+1)]:hits;
}

export function roadHits(map:RoadMap,point:PointLike,layers?:string[]){
 const hits=prioritizeWarning(query(map,point,layers));
 // A direct tap on a feature wins. Area fills can still supply the property context.
 if(!layers||hits.some(hit=>hit.layer?.type!=='fill'||
  hit.properties?.kind==='bma_closed'||hit.properties?.kind==='bma_restricted'))return hits;
 const nearby=prioritizeWarning(nearbyRoads(map,point,layers));
 return nearby.length?[...nearby,...hits]:hits;
}

const accessSources=[
 'id-private-crossings','blm-travel-rules','regional-road-network','id49-access','mt-a620-access','wa-access-roads',
 'king-private-signs','road-facilities','wa-road-barriers',
 'community-roads','road-check-gates','road-check-crossings','road-check-gaps','road-check-observations','road-check-other-gaps','regional-forest-rights',
];

/** Keep the underlying unit or zone panel from covering the next access tap. */
export function isRoadTap(map:RoadMap,point:PointLike){
 if(!accessSources.some(id=>map.getSource(id)))return false;
 if(roadHits(map,point).some(hit=>accessSources.includes(hit.source)))return true;
 return nearbyRoads(map,point,map.getLayersOrder()).length>0;
}
