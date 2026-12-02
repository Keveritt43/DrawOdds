/** Keep overlapping boundary systems separate on a unit's detail map. */
export function detailMapBoundary(state: string, focus: string, name: string): boolean {
 if (state === 'UT') return name === focus;
 if (state === 'WA' && !/^\d{3}$/.test(focus)) return name === focus;
 if (state === 'OR') return /^[A-Z]{2}-\d{2}$/.test(focus) === /^[A-Z]{2}-\d{2}$/.test(name);
 return true;
}
