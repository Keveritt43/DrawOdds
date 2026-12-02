/** A Colorado unit number must never resolve to the same-numbered Idaho grid. */
export function explorerGrid<T>(state:'ID'|'CO'|'WY'|'MT'|'NM'|'AZ'|'OR'|'NV'|'UT'|'WA', unit:string, idaho:Record<string,T>, colorado:T|undefined):T|undefined {
 return state==='ID'?idaho[unit]:colorado;
}
