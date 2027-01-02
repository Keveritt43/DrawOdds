import index from '../../public/road-photos/index.json';

export const photoFilters = [
  {value:'photoTrack', kind:'track', label:'Track visible'},
  {value:'photoSeparate', kind:'separate', label:'Apparent separation'},
  {value:'photoUnclear', kind:'unclear', label:'Unclear in photo'},
];

type Photo = {year:number, kind:string, note:string, xy:number[][]};
const photos: Record<string,Photo> = index;

export function gapPhoto(key:string):Photo|undefined {
  return Object.hasOwn(photos,key) ? photos[key] : undefined;
}

export function photoKeys(value:string) {
  const filter=photoFilters.find(f=>f.value===value);
  return filter && Object.keys(photos).filter(key=>photos[key].kind===filter.kind);
}
