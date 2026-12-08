import { presetName, presetNameKey } from './filterPresets';
import { readExplorerView, writeExplorerView } from './idExplorerView';
import { enabledStates, type StateCode } from './states';

export const MAP_VIEWS_KEY = '_map_views';
export const MAP_VIEW_LIMIT = 20;
export const MAP_VIEW_NAME_LIMIT = 60;
export type SavedMapView = { id: string; state: StateCode; name: string; settings: string; version: number };

export function mapViewState(value: unknown): StateCode | undefined {
  return enabledStates().find(state => state.code === value)?.code;
}

export function mapViewId(value: unknown): string | null {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value) ? value : null;
}

function cleanSettings(value: unknown) {
  const parsed = typeof value === 'string' && value.length <= 500 ? readExplorerView(value) : null;
  return parsed ? writeExplorerView(parsed) : null;
}

export function readSavedMapViews(points: unknown): SavedMapView[] {
  const raw = (points as Record<string, unknown> | null)?.[MAP_VIEWS_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, enabledStates().length * MAP_VIEW_LIMIT).flatMap(row => {
    const id = mapViewId(row?.id);
    const state = mapViewState(row?.state);
    const name = presetName(row?.name);
    const settings = cleanSettings(row?.settings);
    return id && state && name && settings && Number.isSafeInteger(row?.version) && row.version > 0
      ? [{ id, state, name, settings, version: row.version }] : [];
  });
}

export type MapViewChange = { action: 'create' | 'update'; state: StateCode; name: string; settings: string; id: string; version: number }
  | { action: 'delete'; id: string; version: number };

export function parseMapViewChange(input: unknown, newId: string): MapViewChange | null {
  if (!input || typeof input !== 'object') return null;
  const body = input as Record<string, unknown>;
  const { action } = body;
  if (action !== 'delete' && action !== 'create' && action !== 'update') return null;
  const id = action === 'create' ? newId : mapViewId(body.id);
  const version = action === 'create' ? 0 : Number.isSafeInteger(body.version) ? body.version as number : 0;
  if (!id || (action !== 'create' && version < 1)) return null;
  if (action === 'delete') return { action, id, version };
  const state = mapViewState(body.state);
  const name = presetName(body.name);
  const settings = cleanSettings(body.settings);
  return state && name && settings ? { action, id, state, name, settings, version } : null;
}

export function changeSavedMapViews(current: SavedMapView[], change: MapViewChange) {
  const existing = current.find(view => view.id === change.id);
  if (change.action !== 'create' && (!existing || existing.version !== change.version)) {
    return { error: 'This map view changed elsewhere. Reload and try again.' } as const;
  }
  if (change.action === 'delete') return { views: current.filter(view => view.id !== change.id), saved: null } as const;
  if (existing && existing.state !== change.state) return { error: 'A saved view belongs to one state.' } as const;
  const inState = current.filter(view => view.state === change.state);
  if (inState.some(view => view.id !== change.id && presetNameKey(view.name) === presetNameKey(change.name))) {
    return { error: 'A view in this state already has that name.' } as const;
  }
  if (!existing && inState.length >= MAP_VIEW_LIMIT) {
    return { error: `You can save up to ${MAP_VIEW_LIMIT} views per state.` } as const;
  }
  const saved = { id: change.id, state: change.state, name: change.name, settings: change.settings, version: change.version + 1 };
  return { views: [...current.filter(view => view.id !== saved.id), saved].sort((a,b)=>a.name.localeCompare(b.name)), saved } as const;
}

export function statewideMapHref(state: StateCode, id?: string, edit = false) {
  const params = new URLSearchParams({ state, terrain: '1' });
  if (id) params.set('view', id);
  if (edit) params.set('editView', '1');
  return '/map?' + params;
}
