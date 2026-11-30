/** A Colorado unit number must never resolve to the same-numbered Idaho grid. */
export function explorerGrid<T>(state:'ID'|'CO', unit:string, idaho:Record<string,T>, colorado:T|undefined):T|undefined {
 return state==='CO'?colorado:idaho[unit];
}
