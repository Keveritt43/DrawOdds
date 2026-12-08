# Advanced metrics backlog

This list comes from the owner's "Advanced Hunting Metrics Implementation Guide" (Nov 2026). It is a backlog, not a commitment. The Idaho mapped-route and elevation pilot below is implemented separately from the broader ideas in this table. Each metric needs the same evidence a shipped metric needs (see [data-dictionary.md](data-dictionary.md)): a source, a vintage, a definition, validation against known places, and a label explaining what it does **not** mean.

## How these fit this stack

The guide assumes Snowflake, dbt and Fivetran. This project runs on Postgres with Prisma on Railway, and PostGIS is not assumed. The pattern that already works is the one Colorado public land uses (`scripts/build-co-land.py`):

- an **offline script** fetches the GIS sources and caches them under `out/`;
- it computes in an equal-area projection (EPSG:5070) with shapely;
- it writes one small summary per unit (a percent, an acreage, a category);
- a reviewed state-scoped load puts that summary into the database.

The web app only reads these summaries. Rasters (DEMs, SNODAS, NDVI) get the same treatment: zonal statistics are computed offline, and only per-unit numbers are stored.

## The metrics, ranked by value per effort

| # | Metric | Source | Main validation risk | Effort | Notes |
|---|---|---|---|---|---|
| 1 | Roadless share: % of public land more than 1 or 2 miles from an open motorized route | USFS MVUM / Road Core, BLM GTLF, IRAs | MVUM is seasonal and per forest. Closed roads still appear in Road Core. | Medium | Best next metric: it fits Access and Elbow room directly. Buffer the open routes, subtract the buffers from public land, report the share of what remains. |
| 2 | Terrain ruggedness (TRI) on public land: Rolling / Steep / Extreme | USGS 3DEP 10 m | Unit sizes are large. Use 30 m for a first pass. | Medium | Mask the DEM to public land first. Use it as a label, not as a score input. |
| 3 | Seasonal range mismatch: an early hunt in a unit that is mostly winter range | USGS ungulate migration corridors/ranges; state seasonal range layers | Coverage is patchy: only studied herds. Missing range data does not mean "no animals." | Medium | A warning only, and only where a mapped range exists. Idaho migration studies already exist. |
| 4 | Burn age 3–8 years (acres in a unit) | NIFC historic perimeters, NLCD | Burn severity is unknown, and so is whether the burn was forest or scrub. | Low | Show the acres and the burn year. "Prime regeneration" is a hypothesis, not a fact. |
| 5 | Snowpack access warning (SWE above 9,000 ft vs normal) | NSIDC SNODAS G02158 | Changes daily, so it needs a schedule. Automatic sync is off by policy. | High (ops) | Only with owner approval for a recurring job. Otherwise publish a dated snapshot. |
| 6 | Deepest point from a road (largest inscribed circle in a wilderness) | NWPS wilderness boundaries plus roads | Private inholdings must be holes in the polygon, not deep wilderness. | Low | Very cheap, but it shows only one number per wilderness, not per unit. |
| 7 | Perennial water far from roads (AZ, NM, NV) | USGS NHD (FCode perennial), BLM guzzlers | Guzzler data is incomplete, and NHD "perennial" is often wrong in deserts. | Medium | Only once a desert state is onboarded. |
| 8 | Trailhead reach (1 h / 3 h hiking isochrones, Tobler) | USFS/BLM recreation sites, 3DEP | Trailhead status goes stale, and the cost surface is a modeled guess. | High | It's a model, so label it modeled. Overlaps heavily with #1. |
| 9 | NDVI green-up / drought | Sentinel-2 / Landsat | Needs cloud masks and a summer-range polygon per unit. | High | Research only. The link to hunting success is unproven. |
| 10 | Migration funnels (corridors × saddles) | USGS corridors, DEM | Too precise to publish: it points people at specific ambush points. | High | Don't build without an explicit owner decision. |

## Rules for any of these

- Public, roadless, rugged and remote are each different from **legal access**. Say so in the label.
- A missing layer means unknown, not zero. Coverage varies by state and forest.
- Don't fold a new metric into Quality until it has been checked against harvest or density data and the score explanation (`/score`) is updated with it.
- Record the source, its vintage and the build date with each per-unit value, so the age of the data can be shown.

## Idaho pilot (November 2026)

A mapped-road/motorized-route and elevation pilot has been developed separately from Quality. See the data dictionary for its exact definitions, source limitations and unit-versus-hunt-area caveat. It uses a 100-m grid and is not a measure of actual pressure or legal access. Do not infer that unspecified metrics in the table above have been implemented.

## Idaho wildfire and overlap pilot (November 2026)

Mapped NIFC perimeters for 2018–2026 now support Idaho unit screening, historical details, map shading and a single-unit overlap map with mapped-route distance, elevation and slope. The wildfire/remote filter measures the actual joint cells. It is a dated, incomplete perimeter inventory, not a burn-severity or forage model; see the data dictionary and `idaho-wildfire-validation.md`. Remaining backlog items above should not be assumed implemented.

## Idaho access sites and environmental conditions (November 2026)

The pilot now shows designated USFS trailheads and BLM trailheads, staging areas and access points, plus a nearby SNOTEL station and unit drought snapshots with prior years. Counts are incomplete access-site indicators, not measured pressure; observations do not predict animal numbers or next-season success. The snow and drought snapshots do not refresh automatically. Source definitions, proximity and coverage limits are in the data dictionary. Existing hunter-density estimates remain the separate observed pressure proxy.

## Idaho visual conditions layers (November 2026)

The single-unit explorer visualizes 2010–2026 mapped fire age, November 17 drought categories, a live external NOAA modeled snow-water layer and the nearby dated SNOTEL point, plus charts of fire-area share, April snow relative to its station median and past drought snapshots. Fire age is not a productivity rating. See the data dictionary and `idaho-visual-validation.md` for source, scale, coverage and overlay limitations.

### Statewide terrain overview

The statewide terrain map uses reduced-resolution mosaics of the published unit wildfire and terrain snapshots, with the available drought polygons and snow stations combined by state. The overview assets record their own snapshot dates. Open a unit for its finer terrain data and local access layers. After rebuilding unit snapshots, run `python scripts/build-state-terrain-overviews.py` with Pillow and Shapely to rebuild the statewide packages. Saved map views store a named selection of terrain and weather layers for one state in the user's existing account preferences.

### Potentially remote terrain beyond verified roads

When the one-mile terrain option is enabled, the road pilots add orange shading to public-managed cells outside the original blue mask and more than one straight-line mile from verified roads. The calculation uses verified road vectors and Washington's georeferenced 2026 Green Dot routes. Unknown-access road records are omitted. The original blue mask and screening metrics are preserved. Statewide and zone maps show the orange shading where participating units have pilot data. Idaho and Montana road inventories may miss routes across pilot boundaries.

After refreshing pilot road snapshots or terrain grids, run `npm exec -- tsx scripts/select-road-terrain-features.ts` and then `python scripts/build-road-terrain.py` with the existing GIS dependencies. The build uses the verified road legend filter, samples distance at 50 m in local UTM, and adds a margin for raster cells and the georeferenced Washington maps before aligning the output to the existing display grids. Counts and file hashes live in `data/road-terrain-coverage.json`.
