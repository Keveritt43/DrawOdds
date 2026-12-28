'use client';
import { idConditionsUnit, ID_CONDITIONS_DATE } from '@/lib/idConditions';
import { idFirePercent, idFireUnit, FIRE_PERIODS } from '@/lib/idFire';
import { idTerrainUnit } from '@/lib/idTerrain';
import { useStateConfig } from './StateContext';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useFinderRouter } from './FinderBusy';
import { inPageGestures } from '@/lib/mapGestures';
import { addScouting } from './ScoutPanel';
import { addMapLocation } from '@/lib/mapLocation';
import maplibregl, { type ExpressionSpecification, type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { baseStyle, setBasemap, type Basemap, onStyleReady, addStateOutlines } from '@/lib/basemap';
import { MapKey, type KeyItem, type ShadeCategory } from './MapKey';
import { LandToggles } from './LandLayers';
import { divergingClasses, type BreakMode } from '@/lib/breaks';
import { OBJ_SOURCE } from '@/lib/elkObjectives';
import { colorsFor, METRICS, msgSuccessClasses, scoreClasses, trophyClasses, fixedClasses, FIXED_SCALES, OBJECTIVE_LABELS, type FixedScale, fillExpression, fmtNum, IDAHO_BOUNDS, MATCH, ZONE, AREA } from '@/lib/mapMetrics';

import { loadUnits, loadSearchUnits } from "@/lib/unitData";
import { searchBounds, searchUnitLabel } from '@/lib/searchStates';
import { STATES, type StateCode } from '@/lib/states';
import { unpackStats, type PackedStats } from '@/lib/mapStatsPack';

export type MatchStat = { trophy: number | null; score: number | null; odds: number | null; fill: number | null; success: number | null; crowd: number | null; public: number | null; huntable: number | null; objBull: number | null; objCow: number | null; wilderness: number | null; remote?: number | null; remoteHigh?: number | null; fireRecent?: number | null; fireMaturePct?: number | null; drought?: number | null; trailheads?: number | null };
type ShadeKey = 'match' | 'none' | keyof MatchStat;
const pct1 = (v: number) => `${fmtNum(v * 100)}%`;
type Mode = BreakMode | "score" | "trophy" | FixedScale;
/** What the Filtering map can shade by: always the matching hunts' own numbers, never units without a match. */
const SHADES: Record<Exclude<ShadeKey, 'match' | 'none'>, { label: string; mode: Mode; snap?: number; better: 'high' | 'low'; fmt: (v: number) => string; none: string; note: string; labels?: string[]; scaleNote: string }> = {
  drought: { label: 'Moderate or Worse Drought · % of unit (Idaho)', mode: 'pct', better: 'low', fmt: v=>`${fmtNum(v)}%`, none: 'Not measured', note: `Share of each Idaho unit in D1 or worse on ${ID_CONDITIONS_DATE}. US Drought Monitor; a dated snapshot, not a prediction of hunting quality.`, scaleNote: 'Colors show mapped drought coverage.' },
  trailheads: { label: 'Mapped Agency Access Sites · count (Idaho)', mode: 'pct', better: 'high', fmt: fmtNum, none: 'Not measured', note: 'Forest Service trailheads and BLM trailheads, staging areas and access points, November 2026. Incomplete; sites may be closed or duplicated. Not a hunter count or proof of access.', scaleNote: 'Colors show listed sites, not hunting quality.' },
  fireRecent: { label: `Mapped Wildfire Perimeters ${FIRE_PERIODS.recent} · acres (Idaho)`, mode: 'pct', better: 'high', fmt: fmtNum, none: 'Not measured', note: `Acres inside mapped wildfire perimeters, ${FIRE_PERIODS.recent}, in each Idaho unit. Perimeters can contain unburned and private land; inventory is incomplete and is not a forage or access measure. Overlapping perimeters count once.`, scaleNote: 'Colors describe mapped area, not hunting quality.' },
  fireMaturePct: { label: METRICS.idFireMaturePct.label + ' (Idaho)', mode: 'burnShare', better: 'high',
    fmt: METRICS.idFireMaturePct.fmt, none: METRICS.idFireMaturePct.none, note: METRICS.idFireMaturePct.note, scaleNote: '' },
  remote: { label: 'Remote Public Land · sq mi (Idaho)', mode: 'pct', better: 'high', fmt: fmtNum, none: 'Not measured', note: 'Estimated public land over one mile from mapped roads and motorized trails. Some routes are missing or closed; this does not establish access or hunter pressure. Unit context, not hunt-area acreage. Sources downloaded November 2026; source vintages vary.', scaleNote: 'Yellow = typical for the matching units.' },
  remoteHigh: { label: 'Remote Public Land Above 9,000 ft · sq mi (Idaho)', mode: 'pct', better: 'high', fmt: fmtNum, none: 'Not measured', note: 'Estimated overlap of public land above 9,000 feet and more than one mile from mapped roads and motorized trails. Some routes are missing or closed; this does not establish access or hunter pressure. Unit context, not hunt-area acreage. Sources downloaded November 2026; source vintages vary.', scaleNote: 'Yellow = typical for the matching units.' },
  trophy: {label:'Trophy Score (Best Matching Hunt)',mode:'trophy',better:'high',fmt:fmtNum,none:'No eligible trophy tier',labels:['Standard','Good','Excellent','Elite'],note:'Highest applicable tier among matching hunts in each unit or hunt area. County associations do not locate individual records, and demand does not measure animal size. Tiers can be provisional when evidence is missing.',scaleNote:'Fixed tiers; Standard is neutral, not a low trophy estimate.'},
  score: { label: 'DrawOdds Score (Best Matching Hunt)', mode: 'score', better: 'high', fmt: (v) => String(Math.round(v)), none: 'Not enough hunters to score', note: 'Highest DrawOdds Score (quality: success, access, elbow room, trophy) among the matching hunts in each unit.', scaleNote: 'Same colors as the score badges.' },
  odds: { label: 'Draw Odds (Best Matching Hunt)', mode: 'odds', better: 'high', fmt: pct1, none: 'No draw data', note: 'Best 5-year first-choice odds, for your residency, among the matching hunts in each unit. Resident general seasons are over the counter (100%).', scaleNote: 'Fixed scale: under 2%, 2-5, 5-10, 10-15 (yellow), 15-30, 30-50, 50-80, 80%+.' },
  fill: { label: 'Draw And Fill (Best Matching Hunt)', mode: 'fill', better: 'high', fmt: pct1, none: 'No draw or too few hunters', note: 'Draw odds × 5-year hunter success: the chance one application ends with an animal, for your residency. Best matching hunt in each unit. Resident general seasons: just success.', scaleNote: 'Fixed scale: 20-30% is yellow.' },
  success: { label: 'Hunter Success (Matching Hunts)', mode: 'sd', snap: 0.05, better: 'high', fmt: pct1, none: 'Too few hunters', note: 'Harvest ÷ hunters over 5 years for the matching hunts in each unit, pooled.', scaleNote: 'Yellow = average for these results, in 5-point steps.' },
  crowd: { label: 'Hunters / Sq Mi (Least Crowded Match)', mode: 'pct', better: 'low', fmt: fmtNum, none: 'No hunter data', note: 'Hunters per square mile of the least crowded matching hunt in each unit. Green = fewer hunters.', scaleNote: 'Yellow = typical for these results.' },
  public: { label: 'Public Land % (Matching Units)', mode: 'land', better: 'high', fmt: (v) => `${fmtNum(v)}%`, none: 'No data', note: 'Federal + state land in each unit with a matching hunt. Does not include Access Yes! or Block Management.', scaleNote: 'Fixed scale: 50-60% is yellow.' },
  huntable: { label: 'Public + Access Program % (Matching Units)', mode: 'land', better: 'high', fmt: (v) => `${fmtNum(v)}%`, none: 'No access program measured', note: 'Public land plus private land open to hunting through the state\'s access program, best matching hunt in each unit: Idaho\'s Access Yes!, and Montana\'s Block Management Type 1 only (you sign yourself in). Montana Type 2 needs landowner or FWP permission and is never included. Montana counts only areas FWP lists for the species. Colorado and Wyoming: not measured.', scaleNote: 'Fixed scale: 50-60% is yellow.' },
  objBull: { label: 'Elk: Bulls vs Population Objective', mode: 'objective', better: 'high', fmt: String, labels: OBJECTIVE_LABELS, none: 'No numeric objective', note: `Bull elk numbers against IDFG's objective for the unit's elk zone (${OBJ_SOURCE}). Above = more bulls than the target.`, scaleNote: '' },
  wilderness: { label: 'Wilderness % (Matching Areas)', mode: 'pct', better: 'low', fmt: (v) => `${fmtNum(v)}%`, none: 'Not measured outside Wyoming', note: 'Share of each Wyoming hunt area that is federally designated wilderness, where a nonresident needs a licensed or resident guide (W.S. 23-2-401). Green = less of the area inside a wilderness boundary. This is not a judgement of the hunting: some of the best areas are almost entirely wilderness. The rule follows the boundary, not the area, so check the official wilderness map before you hunt.', scaleNote: 'Yellow = typical for these results.' },
  objCow: { label: 'Elk: Cows vs Population Objective', mode: 'objective', better: 'high', fmt: String, labels: OBJECTIVE_LABELS, none: 'No numeric objective', note: `Cow elk numbers against IDFG's objective for the unit's elk zone (${OBJ_SOURCE}). Above = more cows than the target; often more antlerless tags.`, scaleNote: '' },
};
const SHADE_CATEGORIES: Record<ShadeKey,ShadeCategory> = {
  none:'display', match:'display', public:'land', huntable:'land', wilderness:'land', trailheads:'land',
  drought:'terrain', remote:'terrain', remoteHigh:'terrain', fireRecent:'terrain', fireMaturePct:'terrain',
  trophy:'trophy', score:'trophy', objBull:'trophy', objCow:'trophy',
  odds:'draw', fill:'draw', success:'harvest', crowd:'harvest',
};
const IDAHO_UNIT_SHADES = ['remote','remoteHigh','fireRecent','fireMaturePct','drought','trailheads'];
/**
 * Filtering map. By default units with a matching hunt are filled blaze orange and the rest are outlines;
 * "Shade" switches the fill to any unit metric (public land, success, crowding, odds) while matching units keep
 * a heavy orange outline. Click a unit to narrow the results to it (click again to clear).
 */
export function HuntMap({ matched, selected, chips, showZones = false, zones = [], areaSpecies = '', matchedAreas = [], selectedArea = '', stats: statsProp = { units: {}, areas: {} }, packedUnits, states, searchGroup, species }: {
  matched: string[]; selected: string; chips: { label: string; href: string }[]; nr?: boolean; showZones?: boolean; zones?: string[];
  /** species hunted by their own hunt areas (pronghorn, moose, sheep, goat; comma list): draw those instead of filling units.
   *  matchedAreas / selectedArea / stats.areas are keyed "<SPECIES>:<area>" */
  areaSpecies?: string; matchedAreas?: string[]; selectedArea?: string;
  species?: string;
  /** the matching hunts' numbers per unit and per hunt area (Filtering computes them from its results) */
  stats?: { units: Record<string, MatchStat>; areas: Record<string, MatchStat> };
  /** Combined Find Hunts sends unit stats packed (src/lib/mapStatsPack.ts); takes the place of stats.units. */
  packedUnits?: PackedStats;
  /** Combined Find Hunts uses namespaced units and fits all selected states. */
  states?: StateCode[];
  searchGroup?: 'DEP' | 'MSG';
}) {
  const st = useStateConfig();
  const stats = useMemo(() => {
    const original = packedUnits ? { units: unpackStats(packedUnits), areas: statsProp.areas } : statsProp;
    const units = Object.fromEntries(Object.entries(original.units).map(([key, value]) => {
      const isIdaho = key.startsWith('ID:') || (!key.includes(':') && !states && st.code === 'ID');
      const t = isIdaho ? idTerrainUnit(key.replace(/^ID:/, '')) : null;
      return [key, { ...value, remote: t ? t.remoteAcres / 640 : null, remoteHigh: t ? t.remoteHighAcres / 640 : null, drought: isIdaho ? idConditionsUnit(key.replace(/^ID:/, ''))?.drought.current ?? null : null, trailheads: isIdaho ? idConditionsUnit(key.replace(/^ID:/, ''))?.trailheads.length ?? null : null, fireMaturePct: isIdaho ? idFirePercent(key.replace(/^ID:/, ''),'mature') : null, fireRecent: isIdaho ? idFireUnit(key.replace(/^ID:/, ''))?.periodAcres.recent ?? null : null }];
    }));
    return { ...original, units };
  }, [packedUnits, statsProp, states, st.code]);
  const el = useRef<HTMLDivElement>(null);
  const keyEl = useRef<HTMLDivElement>(null);
  const stCode = st.code;
  const stBounds = states ? searchBounds(states) : st.code === 'ID' ? IDAHO_BOUNDS : st.bounds;
  const map = useRef<MlMap | null>(null);
  const [mapObj, setMapObj] = useState<MlMap | null>(null);
  const loaded = useRef(false);
  const prevMatched = useRef<string[]>([]);
  const prevSel = useRef("");
  const [kind, setKind] = useState<Basemap>("satellite");
  const [metric, setMetric] = useState<ShadeKey>("match");
  const [err, setErr] = useState("");
  const router = useFinderRouter();
  const sp_ = useSearchParams();
  const spRef = useRef(sp_);
  spRef.current = sp_;

  const areaMode = !!areaSpecies;
  const flat = metric === "match" || metric === "none";
  const S = flat ? null : SHADES[metric as keyof typeof SHADES];
  // classes come from the matching units (or areas) only: the shades spread across these results
  const shownStats = areaMode ? matchedAreas.map((a) => stats.areas[a]).filter(Boolean) : matched.map((u) => stats.units[u]).filter(Boolean);
  const vals = flat ? [] : shownStats.map((x) => x[metric as keyof MatchStat]).filter((v): v is number => typeof v === 'number');
  const statsKey = JSON.stringify(stats).length + ':' + vals.join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // moose / sheep / goat success is judged against fixed standards (see MSG_SUCCESS_BREAKS), not against each other
  const msgSuccess = metric === 'success' && areaSpecies.split(',').some((x) => ['MOOSE', 'BIGHORN', 'GOAT'].includes(x));
  const cls = useMemo(() => (flat || !S ? undefined : msgSuccess ? msgSuccessClasses(vals, 0.01) : S.mode === 'trophy' ? trophyClasses(vals) : S.mode === 'score' ? scoreClasses(vals) : S.mode in FIXED_SCALES ? fixedClasses(vals, S.mode as FixedScale) : divergingClasses(vals, S.mode as BreakMode, S.snap ?? 0)), [metric, statsKey, msgSuccess]);
  const colors = useMemo(() => (S && cls ? colorsFor(cls, S.better) : []), [S, cls]);
  const missingN = flat ? 0 : shownStats.length - vals.length + ((areaMode ? matchedAreas.length : matched.length) - shownStats.length);

  const latestPaint = useRef({ matched, selected, stats });
  latestPaint.current = { matched, selected, stats };
  const paint = () => {
    const { matched, selected, stats } = latestPaint.current;
    const m = map.current;
    if (!m || !loaded.current) return;
    for (const u of prevMatched.current) m.setFeatureState({ source: 'units', id: u }, { match: false, trophy: null, score: null, odds: null, fill: null, success: null, crowd: null, public: null, huntable: null, objBull: null, objCow: null, wilderness: null, remote: null, remoteHigh: null, fireRecent: null, fireMaturePct: null, drought: null, trailheads: null });
    for (const u of matched) m.setFeatureState({ source: 'units', id: u }, { match: true, ...(stats.units[u] ?? {}) });
    prevMatched.current = matched;
    if (prevSel.current) m.setFeatureState({ source: 'units', id: prevSel.current }, { sel: false });
    if (selected) m.setFeatureState({ source: 'units', id: selected }, { sel: true });
    prevSel.current = selected;
  };

  // frame the searched area below the chips and folded key (top-left), nudged right of the key's column
  const fitAll = (m: MlMap, bounds: [[number, number], [number, number]]) => {
    const kh = keyEl.current?.offsetHeight ?? 90;
    const cw = m.getContainer().clientWidth;
    const ch = m.getContainer().clientHeight;
    m.fitBounds(bounds, { padding: { top: Math.min(kh + 18, ch * 0.4), bottom: 12, left: cw > 700 ? Math.min(160, cw * 0.18) : 12, right: 50 }, duration: 0 });
  };
  useEffect(() => {
    if (!el.current || map.current) return;
    let cancelled = false;
    const m = new maplibregl.Map({
      container: el.current,
      style: baseStyle("satellite", states ? states.map(s => STATES[s].agency.short).join(' / ') : st.agency.short),
      bounds: stBounds,
      fitBoundsOptions: { padding: { top: 48, bottom: 110, left: 12, right: 12 } },
      minZoom: states ? 2 : 4,
      maxZoom: 15,
      attributionControl: { compact: true },
    });
    // below 1100px the map sits above the list in the page instead of in a side panel
    inPageGestures(m, "(max-width: 1100px)");
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    addMapLocation(m, 'top-right');
    addScouting(m,'top-right',states?.length?states:[st.code]);
    // full screen takes the map's wrapper, so the key and panels come along
    m.addControl(new maplibregl.FullscreenControl({ container: el.current!.parentElement ?? undefined }), 'top-right');
    onStyleReady(m, async () => {
      let fc;
      let labels;
      try {
        if (states) {
          const data = await Promise.all(states.map(s => loadSearchUnits(s, searchGroup, species)));
          fc = { type: 'FeatureCollection', features: data.flatMap(d => d.fc.features) };
          labels = { type: 'FeatureCollection', features: data.flatMap(d => d.labels.features) };
        } else ({ fc, labels } = await loadUnits(stCode));
        if (cancelled) return;
      } catch (e) {
        setErr('Could not load unit boundaries.');
        console.error(e);
        return;
      }
      m.addSource('units', { type: 'geojson', data: fc as never, promoteId: 'name' });
      m.addLayer({
        id: 'units-fill', type: 'fill', source: 'units',
        paint: { 'fill-color': MATCH, 'fill-opacity': ['case', ['boolean', ['feature-state', 'match'], false], 0.38, 0.02] },
      });
      m.addLayer({
        id: 'units-line', type: 'line', source: 'units',
        paint: {
          'line-color': ['case', ['boolean', ['feature-state', 'match'], false], '#b8460b', '#1d2023'],
          'line-width': ['case', ['boolean', ['feature-state', 'match'], false], 1.6, 0.8],
          'line-opacity': 0.85,
        },
      });
      m.addLayer({
        id: 'units-sel', type: 'line', source: 'units',
        paint: { 'line-color': '#ffd400', 'line-width': ['case', ['boolean', ['feature-state', 'sel'], false], 4, 0] },
      });
      if (!m.getSource('unit-labels')) m.addSource('unit-labels', { type: 'geojson', data: labels as never });
      m.addLayer({
        id: 'units-label', type: 'symbol', source: 'unit-labels',
        minzoom: 3,
        layout: {
          'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 7, 6, 10, 9, 12, 12, 14],
        },
        paint: {
          'text-color': '#1d2023', 'text-halo-color': '#ffffff',
          'text-halo-width': ['interpolate', ['linear'], ['zoom'], 4, 1, 9, 1.6],
        },
      });
      void addStateOutlines(m as never, 'units-label');
      m.on('click', 'units-fill', (e) => {
        if (m.getLayer('areas-fill') && m.getLayoutProperty('areas-fill', 'visibility') === 'visible') return; // areas take the click
        const target = e.features?.find(f => latestPaint.current.matched.includes(String(f.properties?.name))) ?? e.features?.[0];
        const name = String(target?.properties?.name ?? '');
        if (!name) return;
        const p = new URLSearchParams(spRef.current.toString());
        if (p.get('unit') === name) p.delete('unit');
        else p.set('unit', name);
        p.delete('page');
        router.push(`/hunts${p.size ? `?${p}` : ''}`, { scroll: false });
      });
      m.on('mouseenter', 'units-fill', () => (m.getCanvas().style.cursor = 'pointer'));
      m.on('mouseleave', 'units-fill', () => (m.getCanvas().style.cursor = ''));
      loaded.current = true;
      // frame all of Idaho below the chips and folded key (top-left), nudged right of the key's column
      fitAll(m, stBounds);
      paint();
      m.fire('ready'); // units layers exist now: overlays (shading, elk zones, areas) can attach
      setMapObj(m);
    });
    return () => {
      cancelled = true;
      m.remove();
      map.current = null;
      loaded.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(paint, [matched.join(','), selected, JSON.stringify(stats.units)]);

  // Combined Find Hunts keeps one map when the states, drawing or species change: swap the outline data, the
  // boundary credit and the framing instead of rebuilding the map (a rebuild cost ~0.55 s of main thread, Nov 18).
  const dataKey = states ? `${states.join(',')}:${searchGroup ?? ''}:${species ?? ''}` : '';
  const loadedKey = useRef(dataKey);
  useEffect(() => {
    const m = map.current;
    if (!states || !m || !mapObj || loadedKey.current === dataKey) return;
    let cancelled = false;
    (async () => {
      let data;
      try { data = await Promise.all(states.map(s => loadSearchUnits(s, searchGroup, species))); }
      catch (e) { setErr('Could not load unit boundaries.'); console.error(e); return; }
      if (cancelled || !m.getSource('units')) return;
      loadedKey.current = dataKey;
      (m.getSource('units') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: data.flatMap(d => d.fc.features) } as never);
      (m.getSource('unit-labels') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: data.flatMap(d => d.labels.features) } as never);
      // the boundary credit lives on the basemap source: re-add it with this search's agencies, same tiles
      const base = m.getStyle().sources.base as { attribution?: string } | undefined;
      const credit = baseStyle('satellite', states.map(s => STATES[s].agency.short).join(' / ')).sources.base as { attribution?: string };
      if (base && base.attribution !== credit.attribution) {
        const above = m.getStyle().layers.find(l => l.id !== 'base')?.id;
        m.removeLayer('base'); m.removeSource('base');
        m.addSource('base', { ...base, attribution: credit.attribution } as never);
        m.addLayer({ id: 'base', type: 'raster', source: 'base' }, above);
      }
      fitAll(m, searchBounds(states));
      paint();
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, mapObj]);

  // shading: always the matching units only. "match" = flat orange; any other choice colors them by the matching
  // hunts' own numbers (feature-state set in paint), and units without a match stay unfilled outlines
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = () => {
      if (!loaded.current || !m.getLayer('units-fill')) return;
      const base = kind === 'satellite' ? '#ffffff' : '#1d2023'; // unit outlines must read on imagery too
      const isMatch = (v: unknown, a: unknown) => ['case', ['boolean', ['feature-state', 'match'], false], v, a] as unknown as ExpressionSpecification;
      const color = flat || !cls ? MATCH : (fillExpression(['feature-state', metric], cls, colors) as ExpressionSpecification);
      m.setPaintProperty('units-fill', 'fill-color', color);
      m.setPaintProperty('units-fill', 'fill-opacity', metric === 'none' ? 0 : isMatch(metric === 'match' ? 0.38 : 0.7, 0.02));
      m.setPaintProperty('units-line', 'line-color', isMatch(flat ? '#eb6834' : '#1d2023', base));
      m.setPaintProperty('units-line', 'line-width', isMatch(metric === 'none' ? 2.6 : 1.6, 0.8));
      if (m.getLayer('areas-fill')) {
        m.setPaintProperty('areas-fill', 'fill-color', color);
        m.setPaintProperty('areas-fill', 'fill-opacity', metric === 'none' ? 0 : isMatch(metric === 'match' ? 0.35 : 0.7, 0.04));
      }
    };
    apply();
    m.on('ready', apply);
    return () => void m.off('ready', apply);
  }, [metric, cls, colors, kind]);

  // elk zone outlines (violet) whenever elk is in the results; the filtered zone is drawn heavier
  const zonesAdded = useRef(false);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = async () => {
      if (!loaded.current) return;
      if (showZones && !zonesAdded.current) {
        zonesAdded.current = true;
        try {
          const z = await (await fetch('/api/zones')).json();
          m.addSource('zones', { type: 'geojson', data: z.zones });
          m.addSource('zone-labels', { type: 'geojson', data: z.labels });
          m.addLayer({ id: 'zones-casing', type: 'line', source: 'zones', paint: { 'line-color': '#ffffff', 'line-width': 5, 'line-opacity': 0.7 } }, 'units-label');
          m.addLayer({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': ZONE, 'line-width': 2.6 } }, 'units-label');
          m.addLayer({
            id: 'zones-label', type: 'symbol', source: 'zone-labels',
            layout: { 'text-field': ['concat', ['get', 'zone'], ' Zone'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-offset': [0, 1.4], 'text-allow-overlap': false },
            paint: { 'text-color': '#4b23a8', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 },
          });
        } catch (e) {
          zonesAdded.current = false;
          console.error(e);
          return;
        }
      }
      if (!zonesAdded.current || !m.getLayer('zones-line')) return;
      const vis = showZones ? 'visible' : 'none';
      for (const id of ['zones-casing', 'zones-line', 'zones-label']) m.setLayoutProperty(id, 'visibility', vis);
      m.setPaintProperty('zones-line', 'line-width', zones.length ? ['case', ['in', ['get', 'zone'], ['literal', zones]], 4.5, 2] : 2.6);
    };
    apply();
    m.on('ready', apply);
    return () => void m.off('ready', apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showZones, zones.join(',')]);
  useEffect(() => {
    if (map.current && loaded.current) setBasemap(map.current, kind);
  }, [kind]);

  // hunt-area mode (pronghorn): its areas are filled, unit lines and labels fade out of the way; click an area
  // to narrow. With a unit metric picked, the units are shaded and the areas become outlines on top.
  const areasLoaded = useRef('');
  const prevAreas = useRef<string[]>([]);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = async () => {
      if (!loaded.current) return;
      if (areaSpecies && areasLoaded.current !== areaSpecies) {
        try {
          const fc = await (await fetch(`/api/areas?species=${areaSpecies}`)).json();
          if (m.getSource('areas')) (m.getSource('areas') as maplibregl.GeoJSONSource).setData(fc);
          else {
            m.addSource('areas', { type: 'geojson', data: fc, promoteId: 'key' });
            m.addLayer({ id: 'areas-fill', type: 'fill', source: 'areas', paint: { 'fill-color': AREA, 'fill-opacity': ['case', ['boolean', ['feature-state', 'match'], false], 0.35, 0.04] } }, 'units-label');
            m.addLayer({ id: 'areas-line', type: 'line', source: 'areas', paint: { 'line-color': '#0b4f3e', 'line-width': ['case', ['boolean', ['feature-state', 'sel'], false], 4, 1.6] } }, 'units-label');
            m.addLayer({
              id: 'areas-label', type: 'symbol', source: 'areas',
              layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-allow-overlap': false },
              paint: { 'text-color': '#0b4f3e', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
            });
            m.on('click', 'areas-fill', (e) => {
              const name = String(e.features?.[0]?.properties?.name ?? '');
              const species = String(e.features?.[0]?.properties?.species ?? '');
              if (!name) return;
              const p = new URLSearchParams(spRef.current.toString());
              if (p.get('q') === name) p.delete('q');
              else {
                p.set('q', name);
                if (species) p.set('species', species); // area names repeat across species
              }
              p.delete('page');
              router.push(`/hunts${p.size ? `?${p}` : ''}`, { scroll: false });
            });
            m.on('mouseenter', 'areas-fill', () => (m.getCanvas().style.cursor = 'pointer'));
            m.on('mouseleave', 'areas-fill', () => (m.getCanvas().style.cursor = ''));
          }
          areasLoaded.current = areaSpecies;
        } catch (e) {
          console.error(e);
          return;
        }
      }
      const on = !!areaSpecies && !!m.getLayer('areas-fill');
      for (const id of ['areas-fill', 'areas-line', 'areas-label']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
      // units: no fill, faint lines, no unit numbers competing with area names
      m.setLayoutProperty('units-fill', 'visibility', on ? 'none' : 'visible');
      m.setPaintProperty('units-line', 'line-opacity', on ? 0.35 : 0.85);
      m.setLayoutProperty('units-label', 'visibility', on ? 'none' : 'visible');
      if (on) {
        for (const a of prevAreas.current) m.setFeatureState({ source: 'areas', id: a }, { match: false, sel: false, trophy: null, score: null, odds: null, fill: null, success: null, crowd: null, public: null, huntable: null, objBull: null, objCow: null, wilderness: null });
        for (const a of matchedAreas) m.setFeatureState({ source: 'areas', id: a }, { match: true, sel: a === selectedArea, ...(stats.areas[a] ?? {}) });
        prevAreas.current = matchedAreas;
      }
    };
    apply();
    m.on('ready', apply);
    return () => void m.off('ready', apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaSpecies, matchedAreas.join(','), selectedArea, JSON.stringify(stats.areas)]);

  const matchItems: KeyItem[] = areaMode
    ? [{ color: AREA, label: 'Hunt area with a match' }, { color: '#0b4f3e', label: 'Other hunt areas', line: true }]
    : [{ color: MATCH, label: 'Has matching hunts' }, { color: kind === 'satellite' ? '#9aa0a6' : '#1d2023', label: 'No match', line: true }];
  const extraItems: KeyItem[] = [
    ...(metric !== 'match' ? [{ color: kind === 'satellite' ? '#9aa0a6' : '#1d2023', label: `No match (${areaMode ? 'outline' : 'unfilled'})`, line: true }] : []),
    ...(showZones && !areaMode ? [{ color: ZONE, label: zones.length ? `${zones.join(', ')} zone${zones.length > 1 ? 's' : ''}` : 'Elk zones', line: true }] : []),
    ...(selected ? [{ color: '#ffd400', label: `Unit ${searchUnitLabel(selected)} (selected)`, line: true }] : []),
    { color: '#2a0f45', label: 'State line', line: true, dashed: true },
  ];
  const where = areaMode ? "hunt areas" : "units";
  const options = [
    { value: 'match', label: areaMode ? 'Matching Hunt Areas' : 'Matching Hunts', category:SHADE_CATEGORIES.match },
    { value: "none", label: "No Shading (outline matches)", category:SHADE_CATEGORIES.none },
    ...(Object.keys(SHADES) as (keyof typeof SHADES)[])
      .filter(
        (k) =>
          !(areaMode && (k.startsWith("obj") || IDAHO_UNIT_SHADES.includes(k))) &&
          (!IDAHO_UNIT_SHADES.includes(k) || (states ? states.includes('ID') : stCode === 'ID')) &&
          // only Wyoming hunt areas are measured for wilderness, so the option appears only with Wyoming selected
          (k !== 'wilderness' ? true : !!states?.includes('WY')) &&
          (!states && stCode === "ID" ||
            (k === 'huntable' && !!states && (states.includes('ID') || states.includes('MT'))) ||
            !["objBull", "objCow", "huntable"].includes(k)),
      )
      // Idaho alone keeps its own program's name; with Montana selected the option covers both programs
      .map((k) => ({ value: k, category:SHADE_CATEGORIES[k], label: (k === 'huntable' && !states?.includes('MT') ? 'Public + Access Yes! % (Matching Units)' : k === 'huntable' && !states?.includes('ID') ? 'Public + Block Mgmt Type 1 % (Matching Units)' : SHADES[k].label).replace('Units', areaMode ? 'Areas' : 'Units') })),
  ];
  // the map now outlives a change of states: a shading the new search can't offer (wilderness without Wyoming) falls back
  const optionValues = options.map(o => o.value).join(',');
  useEffect(() => { if (!optionValues.split(',').includes(metric)) setMetric('match'); }, [optionValues, metric]);

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} />
      {/* top-left: the active filter chips, then the key (folded: just the shade picker and its colors) */}
      <div className="map-topleft" ref={keyEl}>
        {chips.length > 0 && (
          <div className="chipsbar" aria-label="Active filters">
            {chips.map((c) => <a key={c.label} href={c.href} title="Remove filter">{c.label}</a>)}
          </div>
        )}
        <MapKey value={metric} options={options} onChange={(v) => setMetric(v as ShadeKey)}
          ramp={S ? { classes: cls, colors, fmt: S.fmt, none: S.none, missing: missingN, unit: where, labels: S.labels } : undefined}
          items={matchItems} extraItems={extraItems}
          note={states && (metric === 'odds' || metric === 'fill') ? `Uses each matching hunt's personal odds: historical Idaho odds and Colorado odds at your points in the selected mode. Unknown values stay unshaded. ${S?.scaleNote ?? ''}` : S ? `${S.note} ${msgSuccess ? 'Judged against fixed standards: 60-70% is yellow, 70%+ green, under 50% orange.' : S.scaleNote}` : `Pick another shading to color the matching ${where} by draw odds, success, crowding or public land.`}
          kind={kind} onKind={setKind} err={err} layers={<LandToggles map={mapObj} before="units-line" states={states} />} folded />
      </div>
    </div>
  );
}
