/** Wyoming area numbers overlap across species; keep the species prefix in selection keys. */
export function wyAreaBelongsToSpecies(name: unknown, prefix: 'A'|'D'|'E'): boolean {
 return new RegExp(`^${prefix}\\d+$`).test(String(name));
}
