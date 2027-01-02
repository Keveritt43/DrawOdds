import type {ExpressionSpecification,LineLayerSpecification} from 'maplibre-gl';

// CSS pixels, independent of device pixel ratio. Clamp outside the overview and approach zooms.
function width(overview:number,close:number):ExpressionSpecification {
 return ['interpolate',['linear'],['zoom'],8,overview,11,close];
}

export function roadWidth(index:number,officialGreenDot=false){
 if(index===0)return width(2.5,3.5);
 if(index===1)return officialGreenDot?width(1,1.5):width(1.25,1.75);
 return width(1.9,2.6);
}

export const verifiedOpacity=0.85;

export const bmaRoutes=[
 {kind:'Access Road',label:'Access road',color:'#b6f75c'},
 {kind:'Game Retrieval Road',label:'Game retrieval',color:'#ffcf45'},
 {kind:'Closed Road',label:'Closed road',color:'#ff645b'},
] as const;

export function bmaRoutePaint(color?:string):LineLayerSpecification['paint'] {
 const [access,retrieval,closed]=bmaRoutes;
 return {
  'line-color':color??['match',['get','CLASS'],access.kind,access.color,retrieval.kind,retrieval.color,closed.kind,closed.color,'#b7b7b7'],
  'line-width':width(2.25,3),
  'line-dasharray':[3,1.5],
 };
}
