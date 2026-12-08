import { ID_CONDITIONS_DATE, FIRE_PERIODS, MATURE_FIRE_YEARS } from './idSnapshot';
import type { Classes, BreakMode } from './breaks';
import { benchmarkClasses, divergingClasses, countClasses } from './breaks';
/** Unit shading shared by every map: what each metric means, its color ramp and how to print it. */

export type Sp = 'DEER' | 'ELK' | 'PRONGHORN' | 'MOOSE' | 'BIGHORN' | 'GOAT' | 'BISON';
export type Kind = 'land' | 'general' | 'controlled';
export interface MetricDef {
  label: string;
  kind: Kind;
  field: (sp: Sp, nr: boolean) => string;
  ramp: string[];
  /** which end is good: crowding is better low */
  better?: 'high' | 'low';
  bySpecies?: boolean;
  fmt: (v: number) => string;
  none: string;
  note: string;
  /** category names instead of ranges */
  labels?: string[];
}
const OBJECTIVE_LABELS_C = ['Below objective', 'Within objective', 'Above objective'];
const SPK = (sp: Sp) => ({ DEER: 'Deer', ELK: 'Elk', PRONGHORN: 'Pronghorn', MOOSE: 'Moose', BIGHORN: 'Bighorn', GOAT: 'Goat', BISON: 'Bison' })[sp];
// light -> dark, single hue per meaning: green = land you can hunt, orange = success / odds, plum = crowding
export const GREEN = ['#eef4e6', '#d2e4bf', '#aecd92', '#84b267', '#5b9242', '#346c27'];
export const ORANGE = ['#fdeadc', '#fbcaa7', '#f7a474', '#f27c44', '#d85b18', '#9c3d0a'];
export const PLUM = ['#f4eaf2', '#e2c6dd', '#cb9ac4', '#af6ca7', '#8b4386', '#5f2260'];
export const NODATA = '#e0ddd5';
/** The site's map scale: 7 steps, red (worst) -> yellow (normal for Idaho) -> green (best). */
export const RYG7 = ['#b2182b', '#e0603f', '#f4a95c', '#f7e27a', '#b9dd80', '#66bd63', '#1a9850'];
/** Success rates are bell-shaped (SD steps); odds, crowding and land are lopsided (percentile steps). */
export const fieldMode = (field: string): BreakMode => (/success/i.test(field) ? 'sd' : 'pct');
/** Colors for diverging classes; `better: 'low'` flips the scale (fewer hunters = green). */
export const colorsFor = (cls: Classes, better: 'high' | 'low' = 'high') => {
  const pal = cls.palette ?? RYG7;
  return (cls.idx ?? cls.breaks.concat(0).map((_, i) => i)).map((i) => pal[better === 'low' ? pal.length - 1 - i : i]);
};
/** 8 steps, same family as RYG7: draw odds need more room at the bottom (most controlled hunts are under 15%). */
export const RYG8 = ['#b2182b', '#e0603f', '#f4a95c', '#f7e27a', '#d9ef8b', '#a6d96a', '#66bd63', '#1a9850'];
export const MATCH = '#f0641e';
export const ZONE = '#6a3fd6';
export const AREA = '#0f6e56';

const num = (v: number) => (v >= 10 ? String(Math.round(v)) : v >= 1 ? String(Number(v.toFixed(1))) : String(Number(v.toFixed(2))));
const pctOf = (v: number) => `${num(v)}%`;
export const fmtNum = num;

export type Metric = 'idDrought' | 'idTrailheads' | 'idFireRecent' | 'idFireMaturePct' | 'idRemote' | 'idRemoteHigh' | 'public' | 'huntable' | 'success' | 'pressure' | 'ctlOdds' | 'ctlFill' | 'ctlSuccess' | 'objBull' | 'objCow' | 'ctlQuality' | 'ctlPressure' | 'ctlPoints' | 'ctlCreep' | 'genTrophy' | 'ctlTrophy';
  export const METRICS: Record<Metric, MetricDef> = {
  idDrought: { label: 'Unit in Moderate or Worse Drought (%)', kind:'land', field:()=> 'idDrought', ramp: ORANGE, fmt:v=>`${fmtNum(v)}%`, none:'Not measured', note:`Unit area in D1 or worse on ${ID_CONDITIONS_DATE}. U.S. Drought Monitor; conditions change. Not a forecast of herd or hunting outcomes.` },
  idTrailheads: { label: 'Mapped Agency Access Sites', kind:'land', field:()=> 'idTrailheads', ramp: ORANGE, fmt:fmtNum, none:'Not measured', note:'Forest Service trailheads and BLM trailheads, staging areas and access points in the unit, November 2026 snapshot. Incomplete, may be closed or duplicated; not hunter pressure or proof of access.' },
  idFireRecent: { label: 'Wildfire 1–3 years ago (acres)', kind:'land', field:()=> 'idFireRecent', ramp: ORANGE, fmt:fmtNum, none:'Not measured', note:`Acres in mapped ${FIRE_PERIODS.recent} wildfire perimeters, all land. Perimeters may contain unburned and private ground, inventory is incomplete, and the measure does not establish forage or access. Overlap counts once.` },
  idFireMaturePct: { label: 'Wildfire 3–8 years ago (% of unit)', kind:'land', field:()=> 'idFireMaturePct', ramp: ORANGE, fmt:v=>`${Number(v.toFixed(v<1?2:1))}%`, none:'Not measured', note:`Share of the entire Idaho unit within mapped ${MATURE_FIRE_YEARS} wildfire perimeters. Overlaps count once. Perimeters can contain unburned and private ground, and the inventory is incomplete. Darker orange means a larger share.` },
  idRemote: { label: 'Remote Public Land (sq mi)', kind: 'land', field: () => 'idRemote', ramp: GREEN, fmt: v => fmtNum(v / 640), none: 'Not measured', note: 'Estimated public land over one mile from mapped roads and motorized trails. Route coverage is incomplete, and routes can be closed or private. Not proof of legal access or hunting pressure; Sources downloaded November 2026; source vintages vary.' },
  idRemoteHigh: { label: 'Remote Public Land Above 9,000 ft (sq mi)', kind: 'land', field: () => 'idRemoteHigh', ramp: GREEN, fmt: v => fmtNum(v / 640), none: 'Not measured', note: 'Estimated overlapping public land above 9,000 feet and over one mile from mapped roads and motorized trails. Route coverage is incomplete; not proof of legal access or hunter pressure. Sources downloaded November 2026; source vintages vary.' },
 genTrophy: {label:'Trophy Score (General Hunts)',kind:'general',bySpecies:true,ramp:GREEN,fmt:num,none:'No eligible hunt',field:sp=>`genTrophy${SPK(sp)}`,labels:['Standard','Good','Excellent','Elite'],note:'Highest eligible general-hunt tier for this unit. Geographic associations can cover a small part of a unit and do not locate individual records; a Standard unit is not evidence of low trophy potential.'},
 ctlTrophy: {label:'Trophy Score (Controlled Hunts)',kind:'controlled',bySpecies:true,ramp:GREEN,fmt:num,none:'No eligible hunt',field:sp=>`ctlTrophy${SPK(sp)}`,labels:['Standard','Good','Excellent','Elite'],note:'Highest eligible controlled-hunt tier for this unit, including applicable season restrictions. Geographic associations can cover a small part of a unit and do not locate individual records; Standard is neutral.'},
 ctlQuality: {label:'Quality (Best Antlered Hunt)',kind:'controlled',bySpecies:true,ramp:GREEN,fmt:num,none:'Insufficient validated inputs',field:sp=>`ctlQuality${SPK(sp)}`,note:'Highest Quality of an adult buck/bull hunt touching the unit. Same fixed scoring model as Idaho.'},
 ctlPressure: {label:'Hunters / Sq Mi (Least Crowded Antlered Hunt)',kind:'controlled',bySpecies:true,ramp:PLUM,better:'low',fmt:num,none:'No density data',field:sp=>`ctlPressure${SPK(sp)}`,note:'Lowest annual hunter density among adult buck/bull hunts touching the unit. Colorado deer density includes overlapping general/OTC elk unit-season participation (all-license proxy). Multi-unit hunt averages are not local crowd counts.'},
 ctlPoints: {label:'Points Needed (Easiest Antlered Hunt)',kind:'controlled',bySpecies:true,ramp:ORANGE,better:'low',fmt:num,none:'No observed cutoff',field:(sp,nr)=>`ctlPoints${nr?'Nr':'Res'}${SPK(sp)}`,note:'Lowest latest-actual preference-point cutoff for your residency among adult buck/bull hunts touching the unit.'},
 ctlCreep: {label:'Point Creep (Lowest Antlered Hunt)',kind:'controlled',bySpecies:true,ramp:ORANGE,better:'low',fmt:num,none:'No point trend',field:(sp,nr)=>`ctlCreep${nr?'Nr':'Res'}${SPK(sp)}`,note:'Lowest annual cutoff trend for your residency among adult buck/bull hunts touching the unit; points per year, not a future guarantee.'},
  public: {
    label: 'Public Land %', kind: 'land', field: () => 'publicPct', ramp: GREEN, fmt: pctOf, none: 'No data',
    note: 'Federal + state land, from IDFG unit pages. Does not include Access Yes!.',
  },
  huntable: {
    label: 'Public + Access Yes! %', kind: 'land', field: () => 'huntablePct', ramp: GREEN, fmt: pctOf, none: 'No data',
    note: 'Public land plus private land enrolled in Access Yes! (open to hunting by agreement).',
  },
  success: {
    label: 'General Season Success %', kind: 'general', bySpecies: true, ramp: ORANGE, fmt: pctOf, none: 'No general season / under 50 hunters',
    field: (sp) => (sp === 'ELK' ? 'genSuccessElk' : 'genSuccessDeer'),
    note: 'Harvest ÷ hunters, general seasons, all weapons, last 5 seasons (only seasons after a boundary change).',
  },
  pressure: {
    label: 'General Season Hunters / Sq Mi', kind: 'general', bySpecies: true, ramp: PLUM, better: 'low', fmt: num, none: 'No general season',
    field: (sp) => (sp === 'ELK' ? 'huntersSqMiElk' : 'huntersSqMiDeer'),
    note: 'Average general-season hunters per year (all weapons) ÷ unit square miles. Green = fewer hunters.',
  },
  ctlOdds: {
    label: 'Controlled Draw Odds (Best Antlered Hunt)', kind: 'controlled', bySpecies: true, ramp: ORANGE, fmt: (v: number) => pctOf(v * 100), none: 'No buck / bull controlled hunt',
    field: (sp, nr) => `ctlOdds${nr ? 'Nr' : 'Res'}${SPK(sp)}`,
    note: 'Best 5-year first-choice odds, for your residency, of any adult buck / bull / ram controlled hunt touching the unit (antlerless and youth hunts left out; mountain goat hunts are either sex).',
  },
  ctlFill: {
    label: 'Controlled Draw And Fill (Best Antlered Hunt)', kind: 'controlled', bySpecies: true, ramp: ORANGE, fmt: (v: number) => pctOf(v * 100), none: 'No buck / bull hunt, or too few hunters',
    field: (sp, nr) => `ctlFill${nr ? 'Nr' : 'Res'}${SPK(sp)}`,
    note: 'Draw odds × hunter success (5-year): the chance one application ends with an animal, for your residency. Best adult buck / bull / ram hunt touching the unit.',
  },
  ctlSuccess: {
    label: 'Controlled Hunt Success %', kind: 'controlled', bySpecies: true, ramp: ORANGE, fmt: pctOf, none: 'No buck / bull hunt, or too few hunters (50; 10 for moose, sheep, goat)',
    field: (sp) => `ctlSuccess${SPK(sp)}`,
    note: 'Harvest ÷ hunters over 5 years, all adult buck / bull controlled hunts touching the unit together (a hunt spanning several units counts in each).',
  },
  objBull: {
    label: 'Elk: Bulls vs Population Objective', kind: 'land', field: () => 'objBull', ramp: GREEN, fmt: String, none: 'No numeric objective', labels: OBJECTIVE_LABELS_C,
    note: 'Bull elk numbers against IDFG’s objective for the elk zone (Big Game 2026 Seasons & Rules, p. 34). Above = more bulls than the target.',
  },
  objCow: {
    label: 'Elk: Cows vs Population Objective', kind: 'land', field: () => 'objCow', ramp: GREEN, fmt: String, none: 'No numeric objective', labels: OBJECTIVE_LABELS_C,
    note: 'Cow elk numbers against IDFG’s objective for the elk zone (Big Game 2026 Seasons & Rules, p. 34). Above = more cows than the target, often with extra antlerless tags.',
  },
};
export const METRIC_KEYS = Object.keys(METRICS) as Metric[];

export type { Classes } from './breaks';

/** Spread n colors across a 6-color ramp, keeping the darkest. */
export const pickRamp = (ramp: string[], n: number) =>
  Array.from({ length: n }, (_, i) => ramp[n === 1 ? ramp.length - 1 : Math.round((i * (ramp.length - 1)) / (n - 1))]);

/** Every field a metric can read (for computing breaks client-side when the server didn't send them). */
export const METRIC_FIELDS = [...new Set(Object.values(METRICS).flatMap((x) => (['DEER', 'ELK', 'PRONGHORN', 'MOOSE', 'BIGHORN', 'GOAT', 'BISON'] as Sp[]).flatMap((sp) => [x.field(sp, false), x.field(sp, true)])))];

/**
 * MapLibre step expression for a metric's classes; units without a number get the no-data gray. `value` is a
 * property name, or any expression (e.g. ['feature-state', 'odds'] for numbers computed in the browser).
 */
export function fillExpression(value: string | unknown[], cls: Classes, colors: string[]): unknown {
  const v = typeof value === 'string' ? ['get', value] : value;
  const steps: (string | number)[] = [colors[0]];
  cls.breaks.forEach((b, i) => steps.push(b, colors[i + 1]));
  return cls.breaks.length
    ? ['case', ['!=', ['typeof', v], 'number'], NODATA, ['step', v, ...steps]]
    : ['case', ['!=', ['typeof', v], 'number'], NODATA, colors[0]];
}

/** Idaho's bounding box: maps open framed on the whole state, clear of the key in the corner. */
export const IDAHO_BOUNDS: [[number, number], [number, number]] = [[-117.25, 41.98], [-111.04, 49.0]];

/**
 * Moose, sheep and goat success runs 60-100%, so ranking units against each other paints a 75% unit red.
 * Judge them against fixed standards instead: under 50% orange, 60-70% yellow, 70%+ greens. No deep red.
 * Values in percent (the unit map); pass scale 0.01 for fractions (Find Hunts).
 */
export const MSG_SUCCESS_BREAKS = [50, 60, 70, 80, 90];
const MSG_SUCCESS_IDX = [1, 2, 3, 4, 5, 6];
export const isMsgSuccess = (field: string) => /^ctlSuccess(Moose|Bighorn|Goat)$/.test(field);
export const msgSuccessClasses = (values: number[], scale = 1) =>
  benchmarkClasses(values, MSG_SUCCESS_BREAKS.map((b) => b * scale), MSG_SUCCESS_IDX);
/** The classes a unit-map field shades by. */
export const classesFor = (field: string, values: number[]): Classes => {
  if (/^(gen|ctl)Trophy/.test(field)) return trophyClasses(values);
  if (/^ctlQuality/.test(field)) return scoreClasses(values);
  if (isMsgSuccess(field)) return msgSuccessClasses(values);
  const fixed = fixedScale(field);
  if (fixed) return fixedClasses(values, fixed);
  // success (percent): spread around Idaho's average, but in 5-point steps
  return divergingClasses(values, fieldMode(field), /success/i.test(field) ? 5 : 0);
};

/** Stable tier colors; a missing tier never changes the meaning of another color. */
export const trophyClasses = (values: number[]): Classes => ({breaks:[65,80,100], counts:countClasses(values,[65,80,100]), idx:[0,1,2,3], palette:['#aaa9a5','#b6d59c','#62ae61','#166b35']});

/** DrawOdds Score (0-100) in the badges' 7 even steps, so the map and the cards agree. */
export const scoreClasses = (values: number[]) =>
  benchmarkClasses(values, [1, 2, 3, 4, 5, 6].map((i) => (100 / 7) * i), [0, 1, 2, 3, 4, 5, 6]);

/**
 * Fixed scales where a percent means the same thing everywhere (draw odds, land). Seven steps, red to green.
 * Odds have 8 steps, fine-grained at the bottom where most controlled hunts sit: 10-15% is yellow. Values as stored: odds and draw-and-fill 0-1, land 0-100.
 */
export const FIXED_SCALES = {
  // under 2, 2-5, 5-10, 10-15 (yellow), 15-30, 30-50, 50-80, 80+
  odds: [0.02, 0.05, 0.1, 0.15, 0.3, 0.5, 0.8],
  fill: [0.05, 0.1, 0.2, 0.3, 0.45, 0.6],
  land: [25, 40, 50, 60, 75, 90],
  burnShare: [0.5, 1, 3, 7, 15],
  // elk population objectives: 0 below, 1 within, 2 above (no deep red / deep green: three plain categories)
  objective: [0.5, 1.5],
} as const;
export type FixedScale = keyof typeof FIXED_SCALES;
const FIXED_IDX: Record<FixedScale, number[]> = { odds: [0, 1, 2, 3, 4, 5, 6, 7], fill: [0, 1, 2, 3, 4, 5, 6], land: [0, 1, 2, 3, 4, 5, 6], objective: [1, 4, 6], burnShare: [0, 1, 2, 3, 4, 5] };
export const fixedScale = (field: string): FixedScale | null =>
  field === 'idFireMaturePct' ? 'burnShare' : /^obj/i.test(field) ? 'objective' : /Odds/.test(field) ? 'odds' : /^ctlFill/.test(field) ? 'fill' : /^(publicPct|huntablePct)$/.test(field) ? 'land' : null;
export const fixedClasses = (values: number[], scale: FixedScale) => benchmarkClasses(values, [...FIXED_SCALES[scale]], FIXED_IDX[scale], scale === 'odds' ? RYG8 : scale === 'burnShare' ? ORANGE : undefined);
export const OBJECTIVE_LABELS = OBJECTIVE_LABELS_C;

/** Integer point bands, retaining the hunter's points as yellow even near zero. */
export function pointsClasses(values: number[], points: number): Classes {
  const levels = Array.from({ length: 6 }, (_, i) => points - 2 + i).filter(v => v > 0);
  const cls = benchmarkClasses(values, levels, Array.from({ length: levels.length + 1 }, (_, i) => 6 - levels.length + i));
  cls.labels = [levels[0] === 1 ? '0' : String(levels[0] - 1) + " or lower", ...levels.map((v, i) => i === levels.length - 1 ? String(v) + "+" : String(v))];
  return cls;
}
