# Road access evidence layers

Idaho, Montana and Washington use the same independently selectable road classes. Blue shows verified public vehicle routes, gray shows mapped roads with unknown vehicle access, and pink shows agency-listed private roads. The blue layer draws above the other road classes. Separate source filters let users hide agency inventories. Red Xs mark confirmed vehicle restrictions such as Forest Service seasonal schedules or documented state-agency closures. These symbols do not express land ownership or foot access.

The regional snapshot covers state transportation routes, applicable local public-road exports, full-size Forest Service designations and explicitly open BLM records. USGS transportation archives supply unknown-access road and trail geometry. Explicit private-road classification depends on agency coverage. Access Yes! and FWP Block Management features have their own switches and property rules. BLM easements remain separate.

Washington shows the six May 2026 DNR map sheets. The highlighted route layer includes agency-designated public-access exceptions. Green Dot rules apply inside the management boundary, and posted and seasonal restrictions still apply. The PDF boundary strokes do not form complete management polygons, so absence from a Green Dot route overlay does not by itself place a red X on an inventory line. Confirm the affected area and exceptions using the official agency map.

## Rebuild

1. For a fresh statewide snapshot, use a fresh cache directory at `out/state-road-sources`. Run `python scripts/fetch_state_road_sources.py ID` (then `MT` and `WA`). Interrupted fetches can reuse the same snapshot cache and complete missing batches.
2. Run `python scripts/download_terrain_roads.py Idaho Montana Washington` to prepare the USGS inputs. Run `npm exec -- tsx scripts/classify-state-roads.ts ID` for each state, then `python scripts/build-state-road-tiles.py ID MT WA`. Manifests record source counts and URLs.
3. Place the six official PDFs in `out/wa-green-dot/<sheet>-current.pdf`, render them with `python scripts/render-wa-green-dot.py`, and run `node scripts/extract-wa-green-dot.mjs`. Review the edition and georeferencing before publishing changes.
4. Extract the existing local pilot data with `npm exec -- tsx scripts/select-road-terrain-features.ts`. Run `python scripts/build-road-terrain.py` to rebuild the unit and statewide orange layers and their coverage manifest.
