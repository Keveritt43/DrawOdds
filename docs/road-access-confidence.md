# Road access evidence layers

All ten states use the same independently selectable road classes. Cyan shows verified public vehicle routes, periwinkle shows numbered county roads that are likely public, pink shows roads listed as private, and gray (off by default) shows mapped roads with unknown vehicle access. The verified layer draws above the other road classes. Separate source filters let users hide agency inventories. Red Xs mark confirmed vehicle restrictions such as Forest Service seasonal schedules or documented state-agency closures. These symbols do not express land ownership or foot access.

The Idaho, Montana and Washington snapshot covers state transportation routes, applicable local public-road exports, full-size Forest Service designations and explicitly open BLM records. The other seven states have the Forest Service, BLM and easement records only. USGS transportation archives supply unknown-access road and trail geometry. Explicit private-road classification depends on agency coverage. Access Yes! and FWP Block Management features have their own switches and property rules. BLM easements remain separate.

Washington shows the six May 2026 DNR map sheets. The highlighted route layer includes agency-designated public-access exceptions. Green Dot rules apply inside the management boundary, and posted and seasonal restrictions still apply. The PDF boundary strokes do not form complete management polygons, so absence from a Green Dot route overlay does not by itself place a red X on an inventory line. Confirm the affected area and exceptions using the official agency map.

## Private and county roads from the national road file (December 2026)

Until this change the build kept only the geometry of the USGS National Transportation Dataset, which is mostly Census TIGER/Line. Private roads came from Blaine County (Idaho), Kittitas County (Washington) and Montana's ownership field, so almost every private ranch road elsewhere was "unknown". `scripts/census_road_class.py` now reads the attributes:

| Kind | Class | Rule |
|---|---|---|
| `usgs_highway` | verified public | carries an Interstate, U.S. or state route number |
| `usgs_county` | likely public | carries a county road number or name such as "Co Rd 12" |
| `usgs_private` | listed private | Census code S1740 (private road for service vehicles), unless contradicted |
| `usgs_road` | unknown | everything else |

An S1740 road goes back to unknown when it has a route or county number, when at least two of three sample points are on public-managed cells of the unit terrain masks, or when all three points lie within 12 m of an agency-verified public road.

### Backtest against agency-verified roads

Share of national-file segments that lie on (within 12 m at three points) a road the agency inventories verify as public:

| Census class | Idaho | Montana | Washington |
|---|---|---|---|
| S1740 private | 4.1% | 0.6% | 8.3% |
| S1400 local road | 30.1% | 8.0% | 64.8% |
| S1200 secondary highway | 97.3% | 91.3% | 99.0% |

S1740 midpoints fall on public-managed land 3% of the time in Idaho, 6% in Montana and 3% in Washington, against 28%, 27% and 5% for local roads. Elsewhere: Wyoming 23%, New Mexico 18%, Utah 16%, Nevada 13%, Arizona 8%, Colorado 6%, Oregon 3%. The public-land rule matters most in the oil and gas states.

Numbered county roads match a verified public road 88% of the time in Idaho and 93% in Washington, the two states with a statewide county inventory, and an agency-listed private road 0% of the time. They are labeled likely public because no agency record confirms the individual road.

### Limits

- S1740 is a Census mapping code, not a legal finding. The popup says so.
- **Recall is low.** Of the segments that agencies list as private, only 15% in Montana, 4% in Blaine County and 0.2% in Kittitas County carry S1740. Most private driveways and lanes are coded as ordinary local roads and stay unknown. Gray must never be read as public.
- Colorado, Wyoming, Utah, New Mexico, Oregon, Nevada and Arizona have no state or county inventory yet. Their unnumbered county roads show as unknown.
- BLM's public display service has only 881 public-motorized records in New Mexico, so most BLM roads there are unknown. BLM records with a seasonal restriction or an unstated access restriction stay unknown in every state.
- The dates behind the seasonal red Xs come from the Forest Service motor vehicle use map. BLM seasonal closures have no machine-readable dates and get no X.

## Rebuild

1. For a fresh statewide snapshot, use a fresh cache directory at `out/state-road-sources`. Run `python scripts/fetch_state_road_sources.py ID` (then each other state code). Interrupted fetches can reuse the same snapshot cache and complete missing batches.
2. Run `python scripts/download_terrain_roads.py Idaho Montana Washington Colorado Wyoming Utah New_Mexico Oregon Nevada Arizona` to prepare the USGS inputs. Run `npm exec -- tsx scripts/classify-state-roads.ts ID` for each state, then `python scripts/build-state-road-tiles.py ID MT WA CO WY UT NM OR NV AZ`. `--reuse-agency` keeps the agency records already in the published tiles and refreshes only the national road file. Manifests record source counts and URLs.
3. Place the six official PDFs in `out/wa-green-dot/<sheet>-current.pdf`, render them with `python scripts/render-wa-green-dot.py`, and run `node scripts/extract-wa-green-dot.mjs`. Review the edition and georeferencing before publishing changes.
4. Extract the existing local pilot data with `npm exec -- tsx scripts/select-road-terrain-features.ts`. Run `python scripts/build-road-terrain.py` to rebuild the unit and statewide orange layers and their coverage manifest.
