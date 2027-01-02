# Road access evidence layers

All ten states use the same independently selectable road classes. All four are visible by default. Cyan shows verified public vehicle routes, periwinkle shows numbered county roads that are likely public, pink shows roads listed as private, and gray shows mapped roads with unknown vehicle access. The verified layer draws above the other road classes. Separate source filters let users hide agency inventories. Red Xs mark confirmed vehicle restrictions such as Forest Service seasonal schedules or documented state-agency closures. These symbols do not express land ownership or foot access.

The Idaho, Montana and Washington snapshot covers state transportation routes, applicable local public-road exports, full-size Forest Service designations and explicitly open BLM records. Colorado, Wyoming, Utah, Oregon, Nevada, Arizona and New Mexico add state-reported highway and local road geometry. USGS transportation archives supply unknown-access road and trail geometry. Explicit private-road classification depends on agency coverage. Access Yes! and FWP Block Management features have their own switches and property rules. BLM easements remain separate.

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
- The state-reported highway file is incomplete for local streets. Unmatched local roads remain unknown unless supported by another source.
- BLM's public display service has only 881 public-motorized records in New Mexico, so most BLM roads there are unknown. BLM records with a seasonal restriction or an unstated access restriction stay unknown in every state.
- The dates behind the seasonal red Xs come from the Forest Service motor vehicle use map. In Idaho and Montana, dashed lines show separate BLM restrictions drawn from the route descriptions.

## December 26, 2026 manual road review

The [Idaho](roads-id.csv), [Washington](roads-wa.csv) and [Montana](roads-mt.csv) tables cover the mapped terrain areas and all 139 counties. The county search used ArcGIS public feature-service titles and descriptions for road and street centerlines. Results included duplicate services, planning layers, unofficial copies and inventories without access attributes. A catalog search cannot cover every municipal record, county resolution, easement, gate or temporary order. Unresolved mileage remains in the reports. The map inventory is not a legal route planner.

- Idaho uses the [ITD local inventory](https://itd.idaho.gov/gis-maps/), highway and Blaine layers plus [Ada County platted roads](https://services2.arcgis.com/dgGjZc6xAH5m5JyP/arcgis/rest/services/Road_Centerline/FeatureServer/19). A negative private flag requires a matching agency public route for blue. A conflicting private flag stays gray in the supplement. In Bannock County, check the [public access layer](https://maps.bannockcounty.us/server/rest/services/Roads/FeatureServer/3) separately from [centerline ownership](https://maps.bannockcounty.us/server/rest/services/Roads/FeatureServer/2). Require active records without a vacation entry. Use pink only for private ownership with an explicit negative public-access flag and no matching public record. The statewide Idaho address centerlines have no public-access field.
- Washington adds [Skamania County classifications](https://services3.arcgis.com/uKh72TYBlxpm42Cm/arcgis/rest/services/Skamania_County_Road_Centerlines_General_Purpose/FeatureServer/0) and [active DNR roads marked year-round](https://gis.dnr.wa.gov/site3/rest/services/Transportation/Public_Forest_Roads/FeatureServer/8) to the WSDOT, CRAB and Kittitas layers. Hold back new DNR designations touching any of the six Green Dot sheet footprints. The sheet edge is not a management boundary. The BLM national public and limited motorized road layers both returned zero records in the Washington query envelope. That is a coverage gap.
- Montana compares [MDT local and urban routes](https://gis.mtmdt.us/server/rest/services/MDTGIS/MT_Statewide_Routes/MapServer/0) without a seasonal flag against the [Montana State Library transportation framework](https://msl.mt.gov/geoinfo/msdi/transportation/). Require a matching city, county or public road with no listed limitation. Hold back matching private or restricted routes. All 4,931 DNRC passenger-vehicle results came from USFS GTAC Gap Roads and are excluded as independent authorization.

Agency matches for the added local lines require a route at least 25 m long with every vertex and samples at most 30 m apart within 10 m of corroborating geometry. This allows for shifted linework. It can miss short or partial overlaps and confuse parallel roads. Public and private sources remain separately inspectable. Green Dot raster routes and individual pilot overlays enter the terrain build separately. In these three states only blue vehicle inventory and designated Green Dot routes affect orange. Numbered county roads alone, unknown roads and private roads do not. The original blue terrain mask stays unchanged.

### County cross-check following release 341

The four priority counties went from 90.90 to 12.91 sampled miles with competing classifications. Chouteau changed from 37.81 to 5.53, Custer MT from 32.53 to 0.29, Rosebud from 14.76 to 5.26 and Kittitas from 5.80 to 1.83. These measure map disagreements. They do not count legally adjudicated rights of way.

- In Montana, [MDT travel mileage](https://gis.mtmdt.us/server/rest/services/MDTGIS/Fuel_Tax/MapServer/3) is checked against the state library public ownership inventory and restrictions. [MDT explains the limitations](https://mdt.mt.gov/business/fueltax/docs/open-to-public-travel-routes.pdf). Only 49 additional records passed. Names alone are unreliable, as on Trail Creek Road and RD 428 in Custer.
- In Washington, [Kittitas road log](https://gis.co.kittitas.wa.us/kcgis/rest/services/OpenData/Transportation/FeatureServer/0) records require matching local owner and maintainer and at least 99.5% public-route overlap. Strande Road and parts of Parke Creek Road illustrate why ownership and access must be shown separately.
- In Idaho the [ITD HPMS inventory](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/HPMS/MapServer/12) adds state, county, township and city highway agency records with no reported location error. Exclude private ownership, missing geometry and substantial overlap with agency restrictions. These records are evidence of highway jurisdiction, not a guarantee that the road is currently passable. Broader coverage exposed more partial conflicts, particularly in Kootenai and Bannock.
- Census private codes and Kittitas private ownership records at least 30 m long with at least 95% of length matching blue agency lines are shown as disputed in gray, preserving source IDs and the independent public layer. The match uses both ends of sections up to 25 m long within 10 m of agency geometry. The conflict column reflects remaining disagreements after this adjustment. Gray annotations do not create new blue roads. Partial disagreements remain unresolved.
- 105 Idaho and 26 Montana BLM records designated for smaller vehicles moved out of blue and the orange exclusion buffer. The smaller motorized layer carries them. Technical routes explicitly including four-wheel drive remain eligible.

### Direct county evidence following release 343

A centerline records where a road is mapped. Of 257,956 records in the Montana State Library RoadCenterLine file, 201,921 have blank Access and Ownership fields. The county records below carry more information in some places. Counts include corroboration of existing routes and should never be treated as unique new miles.

- [Missoula County](https://gis.missoulacounty.us/arcgis/rest/services/Base/Base/MapServer/21) contributed 6,946 active public city, county and state segments and 8,965 private segments. Exclude public driveways, neighboring counties and ambiguous jurisdictions from blue.
- [Flathead County](https://maps.flathead.mt.gov/server/rest/services/IMA/Transportation/MapServer/7) contributed 3,482 public and 4,619 private designations. Exclude Forest Service roads from this pass to preserve vehicle restrictions.
- [King County](https://gismaps.kingcounty.gov/arcgis/rest/services/Roads/KingCo_Roads/MapServer/3) contributed 12,140 records for publicly owned streets and rights of way maintained by Road Services. [Yakima County](https://maps.yakimacounty.us/server/rest/services/CountyRoads/RoadSegments/MapServer/0) contributed 1,643 road log records at least 25 meters long with at least 99.5% public-route overlap. A log number alone does not qualify.
- Exclude new blue records touching Green Dot sheet footprints. Withhold new public lines where mapped private or restricted evidence overlaps at least 25 meters or half the line, whichever is shorter. Apply the same threshold to withhold new private lines overlapping existing blue routes. Check both ends of intervals up to 25 meters long within 10 meters of the other record. Partial overlaps, rights of way and seasonal orders still require review.

Unknown mileage fell by 3,442.45 miles in Montana and 21.55 miles in Washington. Most of the Washington county records corroborated existing blue routes. Sampled conflict mileage increased by 2.74 miles in Montana and 0.01 mile in Washington. County totals are rounded and include boundary effects.

To check for positional errors, run `python scripts/profile_unmatched_roads.py MT WA`. This separate diagnostic samples one in 40 generic national road features across the tile extent with a fixed seed. It measures distance to any combination of blue and listed private agency lines at three points per section. Among sampled miles failing the 10 m test, only 105.52 of 3,375.84 miles in MT and 76.98 of 1,757.47 in WA passed at 30 m. Even at 100 m, 3,167.86 miles in MT and 1,525.43 in WA still failed. This is a coverage diagnostic only. Widening the radius risks confusing neighboring roads.

### Forest and county review following release 344

Only in [districts without digital motor vehicle road coverage](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/13), the map supplements the existing layers with [Forest Service roads](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RoadBasic_01/MapServer/0) explicitly marked ALL or PUBLIC with existing status and operational maintenance levels 2 through 5. Level 2 can require high clearance. Blue describes recorded vehicle access. Check current district travel maps, special orders, dates and signs before driving.

- Screen against [closed Forest Service roads](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RoadBasic_01/MapServer/1), private and restricted records and smaller vehicle routes using the preceding 10 m corridor and 25 m or half-length threshold. Withhold new blue lines touching any Washington Green Dot sheet. Missing MVUM data alone never qualifies a road.
- [Lincoln County](https://services.arcgis.com/M8seqoJdDgYgyFge/arcgis/rest/services/NG911_Core_Data_VIEWER/FeatureServer/2) contributed 1,948 government-owned lines matching MDT local roads throughout and 29 private lines screened against public routes. [Beaverhead County](https://services6.arcgis.com/4Q5KtBdRdkRWZXQ9/arcgis/rest/services/ActiveCountyRoads/FeatureServer/0) contributed 123 active or open county road records.
- [Forest Service easements](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MAPLandEasement_01/MapServer/0) join the optional BLM access layer. Check terms by recording number. An easement alone never changes the orange buffer.
- [Okanogan County](https://www.okanogancounty.gov/457/Available-Digital-Data) publishes Dispatch/2026-09-14_roads.zip on okgis.ddns.net. Save as out/okro.zip and run `python scripts/audit_okanogan.py`. Of 2,367 C-coded lines, 2,095 were at least 25 m long with at least 95% overlap with blue agency records. Even 72 P-coded lines met that test. Dispatch codes alone were excluded from access decisions. [King local streets](https://gismaps.kingcounty.gov/arcgis/rest/services/Roads/KingCo_Roads/MapServer/6) and [Yakima functional classes](https://maps.yakimacounty.us/server/rest/services/CountyRoads/Road_Functional_Classifications/MapServer/0) also lack explicit vehicle permission.

| County | Forest roads added | Forest easement areas | Fewer unknown miles |
|---|---:|---:|---:|
| Lincoln | 0 | 874 | 135.53 |
| Beaverhead | 149 | 162 | 677.10 |
| King | 4 | 339 | 0.40 |
| Yakima | 289 | 34 | 225.99 |
| Okanogan | 962 | 253 | 1,156.14 |

Record counts include any intersection with a county. Lincoln already had 1,625 MVUM road records. Okanogan had two. Sampled conflicts rose by 0.12 mile in Montana and 0.04 mile in Washington. State tile extents include approach routes across state lines.

For a manual rebuild run `python scripts/forest_sources.py` with a fresh source cache and `python scripts/merge_forest_roads.py WA MT` after merge_local_roads.py and before the mileage and terrain steps below.

### Timber agreements, trust land and county records following release 345

- [Idaho Large Tracts travel rules](https://idfg.idaho.gov/access/large-tracts/maps) and [IDFG designated routes](https://gisportal-idfg.idaho.gov/hosting/rest/services/Access/Large_Tracts_Access_Agreements/MapServer/0) document conditional use of private timber roads. Of 997 open records, three were smaller than the coordinate precision and collapsed. The remaining 994 enter blue and the one-mile exclusion. The smaller motorized layer carries 314 ATV-only records. One closed record enters the closure layer. The 23 records with no designation supply no permissions. Check current terms and gates. An agreement does not grant travel throughout the surrounding land.
- The optional Idaho layers include 738 timber agreement areas, 42 acquired [Forest Legacy records](https://gisportal-idfg.idaho.gov/hosting/rest/services/Access/Access/MapServer/4) and 6,838 Forest Service easement records. None of those polygons establishes a vehicle route.
- [Bonner street ownership](https://cloudgisapps.bonnercountyid.gov/server/rest/services/Map_Services/Transportation_Public/MapServer/7) and [county maintenance](https://cloudgisapps.bonnercountyid.gov/server/rest/services/Map_Services/Transportation_Public/MapServer/4) agreed on 342 eligible county road records. Another 1,509 private ownership records passed the conflict screen. The general dispatch layer's publication permission was excluded. Across Idaho, unknown mileage fell 772.02 miles while conflict mileage rose 0.84 mile.
- [Montana trust tracts](https://gis.dnrc.mt.gov/arcgis/rest/services/TLMD/AccessMap/MapServer/1) include 3,266 records marked verified with public access by eased road in the query extent. They show destination parcels. Consult the [DNRC travel rules](https://gis.dnrc.mt.gov/images/TLMD/FAQ.pdf) for motorized use. Timberland Block Management terms stay property-specific.
- [Lincoln petition review](lincoln-petitions.csv) compares [historical road records](https://services.arcgis.com/M8seqoJdDgYgyFge/arcgis/rest/services/AddressRoadParcelESN/FeatureServer/1) with the newer county inventory. Select county ownership, open status and a petition field containing digits. Check for matching county ownership along the entire record and reject restricted overlaps. The six qualifying records corroborate existing routes. A reference may be a date, width or book entry and needs review of the original instrument. Unmatched references do not establish a closure.
- [King County historical rights of way](https://kingcounty.gov/en/dept/executive-services/data-information-services/archives/find-it-in-archives/property-land-use/streets-roads) and the [Map Vault](https://kingcounty.gov/en/dept/local-services/transit-transportation-roads/roads-and-bridges/maps-and-records) include petitions, surveys and establishment documents. No Washington lines changed on this pass. Individual dedications still need acceptance, vacation and current-use checks.

For this manual pass use a fresh cache for new source snapshots. Run `python scripts/trust_sources.py` then `python scripts/merge_trust_roads.py ID MT` after the forest pass and before the mileage and terrain builds. The latter also generates the Lincoln review list.

### District and timber review following release 346

The [Idaho district audit](idaho-road-districts.csv) joins the [ITD Local Road Inventory](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/LocalRoadInventory/MapServer/1) to its jurisdiction domain and [district index](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/LocalRoadInventory/MapServer/3). The county column identifies the agency's district. Distances are summed inventory lines in EPSG:5070, so they may overlap and are separate from the national baseline below. In Idaho, Owyhee, Shoshone and Clearwater counties, 21 jurisdictions account for 1,788 included lines and nine additional records without affirmative inventory flags. A district name or an improved road surface alone does not verify access.

The [BLM Idaho state layer](https://gis.blm.gov/idarcgis/rest/services/transportation/BLM_ID_Ground_Transportation_Linear_Features_GTLF/MapServer/0) supplied 86 supplemental lines with specific public full-size designations after overlap checks. A national OHV designation alone was previously sufficient to turn an unspecified vehicle class blue. Following the [BLM field definitions](https://www.blm.gov/sites/blm.gov/files/uploads/IM2015-061_att3.pdf), full-size access now requires an explicit all-motor, street-legal or technical vehicle mode as well as open status and no access or seasonal restriction. Technical roads can require specialized vehicles. 2,450 Idaho and 3,651 Montana lines moved to unknown. Independently verified overlapping roads remain blue. Net unknown mileage increased 23.77 miles in Idaho and 864.10 in Montana.

The Montana property notes are pinned to the linked 2026 editions. Check [Green Diamond](https://fwp.mt.gov/binaries/content/assets/fwp/gisresources/hunting/hunteraccess/blockman/region1/maps/103_greendiamond_2026.pdf), [Stimson Region 1](https://fwp.mt.gov/binaries/content/assets/fwp/gisresources/hunting/hunteraccess/blockman/region1/maps/15_stimson_2026.pdf), [Stimson Region 2](https://fwp.mt.gov/binaries/content/assets/fwp/gisresources/hunting/hunteraccess/blockman/region2/maps/102_stimson_lumber_co_2026.pdf), [SPP North](https://fwp.mt.gov/binaries/content/assets/fwp/gisresources/hunting/hunteraccess/blockman/region1/maps/100_sppmt_north_2026.pdf), [Ashley Lake](https://fwp.mt.gov/binaries/content/assets/fwp/gisresources/hunting/hunteraccess/blockman/region1/maps/104_spp_ashleylake_2026.pdf) and [McGinnis](https://fwp.mt.gov/binaries/content/assets/fwp/gisresources/hunting/hunteraccess/blockman/region1/maps/105_spp_mcginnis_2026.pdf) for entry and vehicle conditions. No general timberland permission was inferred.

After the trust pass, run `python scripts/district_sources.py`, `python scripts/audit_districts.py` and `python scripts/verify_vehicle_modes.py ID MT`. Reselect the pilot features before rebuilding terrain. All fetches remain manual.

### Silver Valley following release 347

The [signed 2026 BLM Silver Valley Map 4](https://www.blm.gov/sites/default/files/docs/2026-03/04%20Motorized%20Route%20Designation%20Silver%20Valley%20Map%202026%20Updated%20GEO12a_signed.pdf) identifies routes and easements open year-round to all motor vehicles. After the vehicle pass, run `python scripts/merge_silver_valley.py <downloaded-pdf>` with PyMuPDF installed, then rebuild Idaho mileage and terrain. A different PDF requires fresh legend and viewport review.

The import uses the 60 all-vehicle paths in the Travel Route Designation layer. It ignores other drawing layers, checks control points in NAD83 UTM zone 11N, and skips very short, substantially duplicated or conflicting paths. The 80 restricted and four non-mechanized paths serve only as exclusions. They do not establish blanket closures or resolve discrepancies with other inventories. The 40 retained paths may overlap existing lines. SV4 numbers identify drawing paths, not agency road numbers. Keep checking posted orders. Units 4 and 6 lost 370 and five orange cells respectively, with original remote counts preserved.

The [Montana BLM map catalog](https://www.blm.gov/maps/georeferenced-PDFs/montana-dakotas) still lists Muddy Creek and Sage Creek. Both maps print an expiration date of December 31, 2016. Neither is used to verify current access.

### Montana Block Management following release 348

FWP publishes multiple maps for some region and BMA number pairs. Match region, number, exact property name and permission type together. Only one distinct sheet may match. The raw points and restrictions lack their own PDF links. Run `python scripts/bma_sheets.py` for a preview and add `--write` to repair those links. Preserve agency route PDFs.

The review checked permission types on 26 FWP sheets. It corrected links for 21 points and five restrictions. For example, Swenson North is Type 1 and Swenson is Type 2. Both are Region 6, number 66. No route geometry or access classification changed, so orange distances remain unchanged. The popup uses the FWP feature end date where available and Montana local time. Always check property season dates separately.

### Lincoln County atlas following release 349

[Lincoln County GIS](https://lincolncountymt.us/gis/) publishes a [2025 road atlas](https://lincolncountymt.us/wp-content/uploads/2025/07/Lincoln-County-Road-Atlas-2025.pdf). Its page 3 explains the limitations of right-of-way and maintenance records. Tap a Lincoln County road record and expand the atlas to open the sheets covering the tapped location. The viewer may require entering the PDF page manually. A sheet can include private streets or omit a road label.

[Atlas review](lincoln-atlas.csv) joins the [42 historical records](lincoln-petitions.csv) to printed names and the geographic frames of the sheets. Lupus Lane record 4659 extends onto sheet 32 without an exact index entry there. This additional sheet is marked by extent only. The atlas does not resolve the 26 records lacking a full county inventory match or the 10 restricted or disputed overlaps. No road permission or terrain distance changed.

After the Lincoln petition pass, run `python scripts/lincoln_atlas.py <atlas-pdf>` with PyMuPDF installed. The script checks the edition, excludes locator maps and converts printed sheet numbers to PDF pages by adding four.

### Idaho route references following release 350

The [ITD local road inventory](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/LocalRoadInventory/MapServer/1) returned 190 Owyhee County records with the same distribution across 131 route IDs as the stored snapshot, but no shared object IDs. Local inventory taps now link to the route and district so the current agency result can show multiple sections. All 22,334 cached local records had usable route identifiers.

The [November 2026 county notice](https://owyheecounty.net/wp-content/uploads/2026/12/2026-ROAD-CLOSURE-PUBLIC-NOTICE.pdf) lists ten roads. [ITD road names](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/RoadNetwork_Other/MapServer/3) and local road geometries put candidate routes in Units 40, 41 and 42. Jordan Street was not accepted as Jordan Creek Road. The notice lacks complete segment descriptions and a reopening date. Use a dated advisory and a county verification link. No whole-road closure marks, ownership changes or distance adjustments follow from this notice. Review manually when the county publishes a change.

### Idaho road labels and unbuilt sections following release 353

[ITD road names](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/RoadNetwork_Other/MapServer/3) cover multiple named sections on some route IDs. A label requires a single primary name covering the full local inventory line within three meters, on the same route ID. Lines shorter than ten meters and ambiguous matches stay unlabeled. This supplies 18,289 names among 22,317 retained inventory records. The remaining 4,028 keep their route identifiers. The [ITD inventory](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/LocalRoadInventory/MapServer/1) and [surface legend](https://apps.itd.idaho.gov/apps/GIS/maps/LocalRoads/SurfaceType/ShoshoneCoRbCurrentRdSurfaceMap.pdf) explain the surface and improvement codes. These describe recorded construction, separate from permission and present driving conditions.

[ITD Future Facility](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/RoadNetwork_Other/MapServer/0) identifies unbuilt sections. Match the same route ID and remove overlap longer than four meters within a half meter of the unbuilt centerline. [The audit](id-unbuilt.csv) shows seven whole records and four partial records removed from this source. Independent agency records remain. Rebuilding all Idaho orange layers changed no mask pixels. Private Drive in Bonner County is an actual road name. The county lists both ownership (record 240) and maintenance (record 92) over the same 457 meters.

After building fresh Idaho road tiles and applying the earlier supplements, run `python scripts/fetch_itd_names.py` with a fresh manual cache, then `python scripts/reconcile_itd_names.py` to preview and repeat with `--write` after review. Rebuild road mileage and orange layers. Use the original inventory snapshot to reintroduce a previously excluded segment if ITD later confirms construction.

### Administrative roads following release 354

The [Forest Service closed-road inventory](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RoadBasic_01/MapServer/1) contains existing roads with mixed open-for-use values. Require an explicit ADMIN designation. Exclude nulls, ALL and any record without usable geometry. Short segments under 25 meters are withheld. Check against verified and likely public roads, MVUM routes including motorized trails, private roads, restricted records and pilot lines. Withhold a candidate if overlap in the 10-meter corridor reaches 25 meters or half the candidate length, whichever is smaller.

The [segment review](forest-admin-review.csv) covers 652 Idaho and 1,062 Montana mapped records. One additional Idaho record and 12 Montana records lacked geometry. Idaho retained 576, with 11 short and 65 overlapping. Montana retained 885, with 29 short and 148 overlapping. The Forest Service filter and administrative roads switch control the gray lines and red Xs starting at zoom 10. This does not identify foot access or change the verified road distances. The release audit compared every preexisting record in the changed tiles and found no edits to those records.

After the other Idaho and Montana supplements, use `python scripts/fetch_forest_admin.py` with fresh manual caches, then `python scripts/merge_forest_admin.py` to preview. Repeat the latter with `--write` after reviewing the counts. All sources remain manual.

### Mileage by state

December 2026 audit, using county totals rounded to whole miles. These are USGS sample matches. A zero private match means no matches in the available agencies, never an absence of private roads. See the linked county and hunt area reports. Wyoming area names already carry a species prefix. Separate pieces of a multiline record never contribute an imaginary connecting segment.

| State | Areas | Counties | Sampled mi | Public match | Private match | Conflict | Signed only | Private code only | County number only | Unknown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| [AZ](roads-az.csv) | 76 | 15 | 182,660 | 25,205 | 135 | 0 | 2,229 | 2,941 | 2,017 | 150,132 |
| [CO](roads-co.csv) | 186 | 64 | 160,002 | 27,190 | 66 | 2 | 2,067 | 4,563 | 26,232 | 99,882 |
| [ID](roads-id.csv) | 100 | 44 | 132,099 | 61,745 | 700 | 60 | 45 | 1,994 | 92 | 67,464 |
| [MT](roads-mt.csv) | 204 | 56 | 175,395 | 30,426 | 4,110 | 28 | 1,109 | 5,716 | 1,946 | 132,059 |
| [NM](roads-nm.csv) | 70 | 33 | 183,399 | 19,011 | 0 | 1 | 6,183 | 3,959 | 4,826 | 149,418 |
| [NV](roads-nv.csv) | 124 | 17 | 116,788 | 14,242 | 0 | 0 | 1,442 | 585 | 660 | 99,859 |
| [OR](roads-or.csv) | 110 | 36 | 210,162 | 48,272 | 237 | 0 | 1,158 | 2,436 | 961 | 157,098 |
| [UT](roads-ut.csv) | 709 | 29 | 119,570 | 31,365 | 0 | 1 | 1,158 | 1,203 | 514 | 85,328 |
| [WA](roads-wa.csv) | 222 | 39 | 147,164 | 79,265 | 606 | 21 | 78 | 2,035 | 41 | 65,118 |
| [WY](roads-wy.csv) | 333 | 23 | 132,049 | 24,606 | 0 | 0 | 1,928 | 3,307 | 1,965 | 100,243 |

### Reading the mileage audit

Each national road record is counted once across tile seams. Split each edge into pieces no longer than 60 m in EPSG 5070, assign each piece by midpoint and compare three points at 10%, 50% and 90% of its length against independent agency linework within 10 m. This measures approximate mapped miles, including split carriageways. Agency-only lines are outside the national baseline. Public and private matches are geographic evidence. Conflicts include contradictory national and agency codes. The remaining columns separate signed routes, private codes, county numbers and unresolved geometry. Proximity alone never authorizes travel. Do not add overlapping hunt units or different species to obtain state totals. Use county rows for that purpose. Zero sampled miles means no sampled baseline segment in that polygon.

## Rebuild

1. For a fresh statewide snapshot, use a fresh cache directory at `out/state-road-sources`. Run `python scripts/fetch_state_road_sources.py ID` (then each other state code). Interrupted fetches can reuse the same snapshot cache and complete missing batches.
2. Run `python scripts/download_terrain_roads.py Idaho Montana Washington Colorado Wyoming Utah New_Mexico Oregon Nevada Arizona` to prepare the USGS inputs. Run `npm exec -- tsx scripts/classify-state-roads.ts ID` for each state, then `python scripts/build-state-road-tiles.py ID MT WA CO WY UT NM OR NV AZ`. `--reuse-agency` keeps the agency records already in the published tiles and refreshes only the national road file. Manifests record source counts and URLs.
3. For ID, WA and MT download the [Montana shapefile](https://ftpgeoinfo.msl.mt.gov/Data/Spatial/MSDI/Transportation/TransportationFramework_SHP.zip) to `out/mt-roads.zip`. Run `python scripts/road_evidence.py ID WA MT` after the base tile build. Use [Census 2024 county polygons](https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_county_500k.zip) in `out/road-county.zip` and the public `/api/units?state=ID` response in `out/road-id.json`. Run `python scripts/reconcile_county_roads.py ID WA MT` after the supplements to regenerate the Kittitas pilot annotations. Then run `python scripts/local_road_sources.py` for fresh county extracts (use `--resume` only for interrupted downloads), `python scripts/merge_local_roads.py MT WA` and `python scripts/audit_road_miles.py ID WA MT`.
4. Place the six official PDFs in `out/wa-green-dot/<sheet>-current.pdf`, render them with `python scripts/render-wa-green-dot.py`, and run `node scripts/extract-wa-green-dot.mjs`. Review the edition and georeferencing before publishing changes.
5. Extract the existing local pilot data with `npm exec -- tsx scripts/select-road-terrain-features.ts`. Run `python scripts/build-road-terrain.py` to rebuild the unit and statewide orange layers and their coverage manifest.

6. Run `python scripts/check_road_shading.py ID WA MT` to check pixel eligibility and sampled distances. All refreshes are manual.

### Bannock County endpoint review, December 27, 2026

Run `python scripts/reconcile_bannock.py` after the Idaho name and unbuilt pass on a fresh snapshot. Review the three cuts before repeating with `--write`, then refresh the road mileage audit and Idaho orange masks. The script expects the untrimmed input. A changed name, missing case or shifted alignment needs fresh review.

[Bannock County roads](https://maps.bannockcounty.us/server/rest/services/Roads/FeatureServer/2) lists active private segments with PublicAccess=No for Lower Rock Creek Road (7261), Toler Road (3995) and Yago Creek Trail (11929). The [commissioners' April 1 minutes, pp. 2–3](https://www.bannockcounty.gov/wp-content/uploads/2025/04/20250401-Minutes-Final.pdf) separately record denial of validation for the Lower Rock Creek dogleg. Use the county linework to locate the restriction. The vote alone does not establish ownership.

Remove only the overlapping ends of ITD 03936AOH000 and 03918AOH000 and the overlapping 409 m record on 03863AOH000. Keep all county records. In each reviewed case the entire removed stretch follows the county line within 15 m and at least 95% is within 10 m. No restriction follows from a road name, an ownership field alone, or a nearby line alone. Other counties need separate review.

### Montana overlapping ownership review · 2026-12-27

[Review of 37 pairs](mt-road-overlaps.csv) compares linework from the national forest [motor vehicle map](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/4), Montana DOT [state maintained](https://gis.mtmdt.us/server/rest/services/MDTGIS/State_Maintained_Routes/MapServer) and [statewide](https://gis.mtmdt.us/server/rest/services/MDTGIS/MT_Statewide_Routes/MapServer/0) inventories with [MSDI ownership](https://gisservice.mt.gov/ArcGIS/rest/services/msdi_transportation_map_v1/MapServer/0). Every original line was within 12 m of the corresponding live geometry along its full length. All 33 ownership records still list private ownership. Their Access fields were empty. These are separate findings from public vehicle designation. Proximity does not establish a right of way.

- 16 pairs involve 12 MVUM records. Confirmed route number, name and vehicle designation including seasonal differences. Old object IDs no longer returned the records. The road popup queries the route near the tap. All 12 midpoint queries returned the matching name.
- 16 pairs involve nine state or secondary highway records. MDT lists state responsibility and maintenance on all nine. Preserve designation and show the ownership caution for these and the MVUM records. Match source, snapshot ID, route ID and name. Recheck the lookup after any manual refresh.
- Five off-system pairings have different names and less than 65 m of private line within 10 m of the blue road, under a quarter of each private line. Keep their own classifications. There is insufficient evidence to transfer access in either direction.
- The two distance columns give the length of the private record inside a 5 or 10 m buffer of the designated record in EPSG:5070. They are screening measurements, not additive mileage. No verified geometry changed.

### Idaho overlaps · 2026-12-27

The [12-pair review](id-road-overlaps.csv) covers 21 records. The ITD local and state highway object numbers were all stale. Requery by RouteID and confirm geometry. ITD [US 20](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/RoadNetwork_Primary/MapServer/6) and W Chinden Ridge Dr run alongside each other, with only 10 m of the private record within 5 m of US 20. Leave each on its own alignment.

Three ITD local records overlap county private classifications on N Plano Ln (ITD spells it Piano), Payne Rd and E Plexi Dr. The map now calls these out explicitly. Five pairings involve seasonal MVUM routes and Blaine County driveway classifications. Keep the MVUM dates and flag the conflicting driveway records on all three affected Forest Service routes. The Muldoon Canyon and Overlake View contacts are short relative to the private records. Do not extend public access down those continuations. The statewide classification and orange masks remain unchanged. County private flags alone do not settle whether an easement exists.

### Washington overlaps · 2026-12-27

The [62-pair audit](wa-road-overlaps.csv) rechecked 98 mapped records. The [Kittitas County private layer](https://gis.co.kittitas.wa.us/kcgis/rest/services/COMPAS/TaxMap/MapServer/18) rotated all 14 object numbers. Requery by full street name, then compare nearby geometry. All 98 snapshot records matched within a 12 m corridor. Distances in the review describe the private line near the designated line. Several WSDOT and CRAB records share the same geometry, so do not add their distances.

Show a caution for substantial overlaps with [Skamania](https://services3.arcgis.com/uKh72TYBlxpm42Cm/arcgis/rest/services/Skamania_County_Road_Centerlines_General_Purpose/FeatureServer/0) and Kittitas records (at least 100 m within 10 m, including 50 m within 5 m, rounded to meters). This screen selects records for a warning only. Proximity does not grant or revoke vehicle access. Keep each source separate and preserve existing designations.

[Forest order 06-17-03-2026-49 and Exhibit A](https://nfs.fs2c.usda.gov/r06/okanogan-wenatchee/alerts/gold-creek-area-winter-closure-cle-elum-ranger-district) supersede normal year-round travel at Gold Creek Pond, Dec 1, 2026 through Mar 31, 2027. The roads paragraph says 4835-142. Exhibit A, the area description, resident exception and MVUM identify 4832-142. Use the mapped approach from 4832 toward 146 for vehicle marks. Show the area warning on the day use spur. Do not infer restrictions on the entire through road or every private continuation. This is a dated order with exemptions, not a change to permanent road geometry or remote shading.

### King County signs and Washington map wiring

The Washington map has its own click and closure layers. Check Gold Creek on /units/wa-335, including both the order link and red Xs. The generic regional layer alone does not run on this unit.

[King County sign inventory](https://gismaps.kingcounty.gov/arcgis/rest/services/Roads/KingCo_Roads/MapServer/2) yielded 70 fixed private road and driveway signs. The optional pink dots are points only at zoom 12 and closer. A sign may face a spur. The road name in this inventory can be the host road. No changes to road linework, inferred public rights or orange shading. Refresh manually with scripts/king_private_signs.py. Mobile signs, transient closure signs and no-outlet signs are excluded.

### Seasonal travel date

All road panels start on Today. Select a calendar day to preview recurring MVUM vehicle windows, Washington Naneum seasonal marks, the dated Gold Creek order and available Montana agreement end dates. Today uses the same state time zones as the road panels. A chosen date is a local calendar day, independent of the device time zone. At a date change, dismiss old popups and recompute closure marks against loaded map features without a data refresh. Published dates cannot predict the condition of gates, weather or temporary closures. Road ownership and orange remoteness use the permanent network and do not vary by day.

## Facility points and endpoint review

Run `python scripts/road_facilities.py ID MT WA` manually. The buffered map extents overlap, so counts are per file and include nearby sites. The [Forest Service](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_InfraRecreationSites_01/MapServer/0) supplies existing trailheads. [BLM](https://gis.blm.gov/natl/rest/services/recreation/BLM_Natl_Recs_pts/MapServer) supplies web-display parking areas (8) and trailheads (14). Keep agency warnings. Mapped sites neither establish public vehicle rights nor change remote shading. Site visibility starts at zoom 10 and follows the corresponding agency filter.

Run `python scripts/audit_road_connectivity.py ID MT WA` to review out/connectivity-STATE.csv. This screens verified vehicle lines for isolated ends facing each other across 20 to 300 meters. Investigate matching labels first. Separate road segments, barriers, missing data and mapping errors can look alike. Never publish the straight lines used for screening. Run `python scripts/test_road_connectivity.py` to check the screen and facility records.

### Lincoln County short links

After the other Montana reconciliation passes, run `python scripts/short_county_links.py` and review the output before repeating with `--apply`. The general corridor test rejects features under 25 m to avoid crossing matches. For this exception, require an actual county geometry between exact endpoints of distinct same-name verified county records, county ownership, no recorded access limit, matching nonseasonal MDT road and state framework public ownership samples every 2 m or less, and no nearby restricted or conflicting record. Skip existing records and geometries already covered within 2 m. See lincoln-short-links.csv for the first review. Retain the separate vehicle closure layer. Rerun the Montana terrain build and shading audit after changes.

### Idaho local agency connectors

Start with a new ID connectivity screen after other road passes. Run `python scripts/id_agency_links.py` manually to check ITD pairs sharing an alphanumeric route ID. Look for ownership code 25 (other local agency) in [HPMS ownership](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/HPMS/MapServer/12). The agency category alone does not qualify. Require the same route through both existing verified ends and the actual agency line within 3 m of the screened gap in both directions. Require a current, error-free [arterial or major collector](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/Planning/MapServer/0) and [two-way facility](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/HPMS/MapServer/5) matching the whole segment within 2 m. Exclude nearby private, conflicting or Forest Service travel records. These are mapped public road classifications. They do not establish current passability.

Review out/id-connectors.csv before copying it to docs/id-connectors.csv. Repeat with `--apply` on the same baseline. It requires the reviewed record list to match. Rebuild Idaho terrain, run the shading audit and check the original tile records are unchanged. The first review found 37 qualifying records of 48 candidates. The other 11 remain unchanged.

### Washington barrier and street review

Run `python scripts/wa_barriers.py` manually to refresh the [DNR gate and barrier layer](https://gis.dnr.wa.gov/site3/rest/services/Transportation/Public_Forest_Roads/FeatureServer/1). The first statewide snapshot has 5,683 mapped points. One record lacked coordinates. A recorded barrier status is independent of travel date and applies to a point. Do not infer whole-road closures or permission from these records.

The DNR gap review in wa-dnr-road-dispositions.csv checks the [forest road inventory](https://gis.dnr.wa.gov/site3/rest/services/Transportation/Public_Forest_Roads/FeatureServer/8) within 10 m of each same-name gap midpoint and lists barrier records within 15 m of the gap. No automatic upgrades. The Seattle and Spokane disposition files screen same-name WSDOT endpoints against [Seattle SND](https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/Street_Network_Database_SND/FeatureServer/0) and [Spokane streets](https://services.spokanegis.org/arcgis/rest/services/Public/MapSpokane_WM_Dynamic/MapServer/76). Seattle requires public, open, motorized street records with legal location indicated. Spokane screening requires established city streets without closure flags. A 3 m corridor check can identify incomplete matches. Even a full match still needs further review. Never infer public vehicle access from street names or stairs.

### Cross-check of forest and easement records

`python scripts/forest_link_review.py` reads the three endpoint screens and writes out/forest-link-review.csv. The archived docs/forest-link-review.csv references the initial 2,457 candidate pairs before the Lincoln County and Idaho local agency corrections. It reports only the forest and rights-of-way evidence. A hold means this particular check does not justify an upgrade. Separate state highway and county reviews can still establish a connection.

The screen looks within 10 m of the gap midpoint in available Forest Service inventory, vehicle travel and recorded easement layers, BLM easements, Montana trust parcels and Idaho timber roads and agreements. It excludes the two endpoint features. Full means the feature buffered by 5 m covers the test line. Polygon coverage does not authorize travel. Counts include overlapping state map extents. Missing midpoint records do not imply a private or closed road.

Only two additional full-size vehicle records reached a midpoint. Both were already blue. At 5 m tolerance, Middle Fork Payette Ridge left all 74.4 m uncovered and McDevitt Jeep Road left 87.3 of 94.5 m uncovered. Neither connects the two road ends. The 42 candidates flagged for recorded-rights review still need the granting documents and permitted modes before changing access.

### Recorded access follow-up

Run `python scripts/rights_county_review.py` with the original endpoint CSVs, county archive and agency caches. See rights-counties.csv. The 42 map pairs refer to 37 distinct endpoint pairs in 21 counties. The state column identifies the buffered map and the counties column locates the screening line. Five pairs repeat across map extents. For example, Bohannon Creek is in Lemhi County, Idaho, even though its candidate came from the Montana extract.

The Forest Service records flag potential restrictions. Recording IDs are leads, not reviewed deeds. [Idaho timber maps](https://idfg.idaho.gov/access/large-tracts/maps) distinguish open routes from agreement areas. The [Montana trust map](https://gis.dnrc.mt.gov/portal/apps/experiencebuilder/experience/?dlg=Legend-Window&id=7b4a375a144542ed9f0cd4b4f6f4cf2b) does not establish vehicle use on a road. BLM instrument 92628 covers only part of the screening corridor. No additional vehicle designations are justified by these records alone. Follow up with the recorder where available, including [Bonner](https://www.bonnercountyid.gov/document-searches), [Lincoln](https://lincolncountymt.us/clerk-and-recorder-home/) and [Lewis and Clark](https://eagle-web.lccountymt.gov/recorder/web/help.jsp). A blank reference means no short numeric reference was extracted.

With easements enabled, road popups list additional visible access records at the tap location in a collapsed section. A repeated map feature is shown once per agency layer and record ID. Proximity or overlap does not change road confidence or terrain.

### Verified-road distance inputs

After changing road records or Green Dot sheets, run `npx tsx scripts/select-road-terrain-features.ts` and `python scripts/pack_remote_roads.py id mt wa co wy ut or nv az nm` for the affected states. The latter reads local inputs only. Review the per-state block indexes and rerun the distance tests. Refresh the worker cache version when inputs change. The existing one-mile terrain builder and audit still run separately. Missing downloads must suppress the custom calculation. Keep overlapping road schedules separate so an unrelated closure cannot remove a mapped route.

## State-reported public roads from the federal highway inventory

Use the [FHWA 2024 HPMS geometry and attributes](https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/HPMS_National_2024_FullJoin_FHWA/FeatureServer/0) and [field definitions](https://www.fhwa.dot.gov/Policyinformation/hpms/fieldmanual/page16.cfm). Count each accepted object once before tile duplication. Counts are inventory sections, not mileage or unique roads.

State | Screened | State agency | County, town or city | Conflict held | Missing or sub-meter
---|---:|---:|---:|---:|---:
CO | 128638 | 94193 | 33109 | 1336 | 0
WY | 68677 | 41943 | 18385 | 1147 | 7202
UT | 104511 | 68969 | 32209 | 1002 | 2331
AZ | 139350 | 82607 | 51903 | 1157 | 3683
NV | 47686 | 35519 | 11382 | 292 | 493
NM | 64773 | 48870 | 13689 | 712 | 1502
OR | 109436 | 90230 | 18092 | 1101 | 13

Use one-way and two-way roadway sections with positive through lanes, public highway agency ownership codes 1–4, functional class 1–7 and no restriction flag. Reject whole sections when at least 20 meters or half their length falls within 10 meters of a conflicting private or restricted route. This conservative screen can omit genuine crossings. Never promote connecting roads by proximity. A link to the actual inventory section appears on tap. One-way designation does not give a travel direction. Check signs and current closures.

Manual rebuild after base road tiles, from the repository root with GIS dependencies installed. Run scripts/fetch_hpms_west.py with uppercase state codes. Run scripts/merge_hpms_west.py first without flags, review counts, repeat with --apply and compare. Run scripts/pack_remote_roads.py and scripts/build-road-terrain.py with lowercase codes, then scripts/check_road_shading.py with uppercase codes. The cache is local. Use a fresh cache for a new source release. Verify source filters and bump asset versions on release.

## County, gate and crossing review, December 2026

[Agency layers and selection fields](../data/road-review-sources.json) include direct private classifications from eight counties. The review began with 356 ArcGIS search results for roads and gates, including duplicates, unrelated states and non-agency copies. Two common traps were road ownership without an access designation and private maintenance without a private road class. Neither by itself passed. The resulting coverage is selective. The 356 counties in the mileage report are a separate geographic count.

County | Candidate sections | Listed private | Withheld
---|---:|---:|---:
Stevens WA | 623 | 587 | 36
Pend Oreille WA | 13 | 10 | 3
Columbia WA | 200 | 168 | 32
Elbert CO | 237 | 195 | 42
Gilpin CO | 4 | 4 | 0
Polk OR | 7,197 | 6,952 | 245
Jackson OR | 67 | 66 | 1
Yavapai AZ | 1,096 | 1,067 | 29

Stevens is a May 2025 export. Some inventories serve 911 dispatch. These are county labels, not adjudicated rights. Polk includes only explicitly labeled private road records with specified road types. Jackson and Stevens require both a private road class and a private owner classification. Withhold missing, out-of-county and sub-meter lines. Withhold sections where at least 20 m or half of the section matches a public or county-numbered route within 10 m, and sections within 10 m of the checked easement or access layers. Shifted linework, short intersections, unmapped grants and seasonal changes can still produce disagreements. No new county record was used to grant public vehicle access.

[Forest Service MAPLand](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MAPLandEasement_01/MapServer/0) adds 8,165 easement features across seven map extents. The extents include approaches across state lines, so counts may repeat an instrument. The agency restriction field refers users to the originating office. Check the instrument, beneficiaries, permitted travel modes, season, and endpoints. A polygon does not confirm a drivable route. Enable the easement layer to load these boundaries on demand.

[Connection review](road-gap-review.csv) covers 3,854 current pairs whose midpoint falls inside the state's county boundaries. Compare detached, facing endpoints 20–300 m apart. Screen within 10 m of the straight gap for a private road, access record or possible restriction and within 25 m for a mapped gate or barrier. An intersection can be incidental. The 86 pairs near an access record require review of the grant or agreement. See each row's source IDs. No segment was drawn or promoted. Map 1,827 midpoint warnings (including five earlier partial crossings in Idaho) where at least one of 81 points on a 100 m grid within 500 m samples public-managed land. This targets approaches, including some city roads. It does not establish access to any particular parcel. Unknown names do not count as matching names.

The 1,410 gate records include 892 Colorado BLM points, 112 Hood River County gates, 67 Oregon Department of Forestry gates and 339 US Fish and Wildlife Service gate records across ten states. Records can coincide. Only explicit calendar intervals and year-round listings are evaluated against the travel date. The absence of a gate or a listed closure is not evidence of open travel. Gate records do not change road classification or remoteness.

### Manual refresh

1. Prepare the existing county and Idaho boundary caches. For Colorado, query the CPW boundarySource in data/co-land.json for GMUID and geometry in EPSG 4326 at six decimal places as out/road-co.json. Require the complete set of terrain keys.
2. Run `python scripts/forest_access_west.py --fetch` using a clean cache and `python scripts/access_inventory.py`. Review the agency predicates and counts before each refresh. Use `python scripts/merge_access_inventory.py` to preview, then repeat with `--apply` and compare the results. Run after public road merges.
3. Run `python scripts/audit_road_miles.py AZ CO ID MT NM NV OR UT WA WY` and `python scripts/audit_road_connectivity.py AZ CO ID MT NM NV OR UT WA WY`, then `python scripts/road_coverage.py` and `python scripts/review_road_gaps.py`. Review totals and update snapshot tests and dates. Refresh asset versions.
4. A missing BLM access restriction had been converted to the string "None" by Python and treated as an explicit NONE. Fixed the source rule and corrected 70 Arizona and 5 Nevada records to unknown, including 12 previously counted as public in distance inputs and 63 counted as small-vehicle. Rebuilt both distance datasets. Rebuild and check terrain for any subsequent changes to verified public vehicles.

### Verification

All 90 distinct agency IDs in the access column resolved on December 29. The 54 Forest Service records referred users to the agency for restrictions. Five of six BLM records listed a book and page and one had no recording reference. Blank fields or a generic NONE string do not establish motor vehicle rights. The remaining IDs represent 26 Idaho timber agreements, one Forest Legacy area and three Montana trust records. No gap was promoted.

Relative to the pre-merge ten-state mileage run on the same national geometry, agency private matches increased by 647.07 sampled miles and unknowns decreased by 607.45 miles. The difference includes private-coded roads now independently matched. Tiny public/private overlaps can include intersections. Tapping a public segment with a visible private record at the same spot surfaces both. The Arizona and Nevada one-mile images were unchanged on rebuild. Independent checks sampled 35,270 and 59,590 shaded locations respectively. The fine-scale distance blocks changed in both states.


### Idaho and Montana follow-up, December 29, 2026

The changes below compare the same USGS sample geometry before and after this pass. A road section can be shorter or longer than the newly matched portion. A national code can gain separate agency support. That is why the changes in measured miles do not add up to the number of previously unknown miles.

| State | New public sections | New private sections | Public match change, mi | Private match change, mi | Conflict change, mi | Unknown change, mi |
|---|---:|---:|---:|---:|---:|---:|
| ID | 74 | 411 | +14.90 | +60.86 | +0.09 | −70.90 |
| MT | 2,167 | 16,905 | +641.86 | +1,397.01 | +2.14 | −1,832.95 |

- [Boundary County road status](https://server.boundarycountyid.org/arcgis/rest/services/Pub_Roads_Addressing/FeatureServer/4) supplied 534 sections with status exactly PRIVATE. Exclude one outside the county outline, 111 short, duplicate or conflicting sections and 11 near access records. The [county GIS explanation](https://boundarycountyid.org/departments/gis/) describes jurisdiction. A road name, absence of maintenance or a statewide 911 record alone cannot establish travel rights.
- The [Montana State Library transportation framework](https://msl.mt.gov/geoinfo/msdi/transportation/) [shapefile](https://ftpgeoinfo.msl.mt.gov/Data/Spatial/MSDI/Transportation/TransportationFramework_SHP.zip) includes private road classifications absent from the web service results. Use active RoadCenterLine records with RoadClass Private. Of 19,685, withhold 304 with a different recorded owner, 1,932 short, conflicting or duplicate sections and 544 near access records. Keep the GlobalID and any Access description. A private label on either map calls for checking permission.
- Screen private lines against existing public routes, county-numbered roads and other agency private records. Hold overlaps of at least 20 m or half the line within 10 m. Withhold sections within 10 m of the reviewed rights, timber or restricted agreement layers. National private codes alone can be corroborated by an agency. Keep conflicting mileage separate.
- Start with 75,634 Idaho and 63,951 Montana sections from the [2024 federal highway inventory](https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/HPMS_National_2024_FullJoin_FHWA/FeatureServer/0) using the ownership, facility, lane and restriction checks above. Require at least 10 m of additional coverage and screen for conflicts, unbuilt Idaho sections, prior Bannock corrections and access records. In Montana require the full line within 10 m of a single matching [MDT route](https://gis.mtmdt.us/server/rest/services/MDTGIS/MT_Statewide_Routes/MapServer/0) in the existing state or nonseasonal local inventory. In Idaho require a matching active ITD route across all three layers used for the local agency connectors above. Require the same highway owner code or other local agency, matching arterial or major collector class and two-way operation. Retain the historical federal source year in the popup. Follow current signs and restrictions.

Idaho went from 892 to 884 candidate gaps, with 334 near public land. New public geometry covered the full straight span within 10 m at three former candidates in Shoshone, Bannock and Clark counties. This test does not establish a through route. Montana went from 213 to 252 candidates, with 139 near public land. Additional mapped sections can reveal isolated ends, and an intersection can remove an earlier candidate. No straight gap line was added. Where possible the map identifies nearby private road names and distinguishes Census-only codes.

For a manual refresh, start from the corrected state tiles and a fresh local cache. Run the existing county and Idaho boundary preparation, place the framework archive at out/mt-roads.zip and run the following from the repository root with the GIS dependencies available.

~~~sh
python scripts/fetch_hpms_west.py ID MT
python scripts/north_road_review.py --fetch-boundary ID
python scripts/north_itd.py
python scripts/north_road_review.py ID MT
~~~

Review the preview sections, counts and SHA-256 values in out/north-* before repeating the last command with --apply. The script refuses changed output. Rebuild road coverage, connectivity and gap markers as above. Prepare pilot geometry with scripts/select-road-terrain-features.ts, then rebuild the distance packs and terrain masks for id and mt. The December checks covered 100 Idaho areas and 204 Montana areas, with 48,069 and 100,028 sampled shaded locations respectively. The Idaho one-mile images stayed unchanged. Both states' distance packs changed.


### Second Idaho and Montana connection review, December 29, 2026

The [change report](id-mt-gap-changes.csv) tracks the previous 1,136 candidate pairs against the new road geometry. The [current endpoint file](road-gap-review.csv) contains 843 Idaho pairs and 232 Montana pairs. It excludes earlier pairs that now touch a newly mapped line. The map retains 29 of those earlier warnings because the new line covers only part of the opening or crosses it.

| State | Added public sections | Earlier spans covered | Earlier partial warnings retained | New warnings | Map warnings near public land | Other map warnings |
|---|---:|---:|---:|---:|---:|---:|
| ID | 810 | 28 | 27 | 14 | 329 | 541 |
| MT | 331 | 24 | 2 | 6 | 144 | 90 |

A covered span requires a continuous new centerline within 10 m of the entire former gap. Only exact connected ends are merged for the test. The 52 matches include six near public land. Six new Montana candidates near public land offset that reduction. No line was drawn between endpoints. The map shows 1,104 remaining warnings across both states. Use Other road gaps to see the 631 outside the near-public sample. No public sample is inconclusive about land ownership.

**Idaho.** Match active [ITD ownership](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/HPMS/MapServer/12) code 25, other local agency, to [functional class](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/Planning/MapServer/0) 3–6 and [two-way facility](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/HPMS/MapServer/5) on the same route. Require each layer to cover the entire section within 3 m and no location errors. Exclude prior unbuilt routes and Bannock cuts. This adds 253 sections. In Ada County require [district pavement](https://gis.achdidaho.org/server/rest/services/ArcGIS_Hub/Pavement_Management/MapServer/1) geometry with a maintenance area, entirely inside [ACHD open highway boundaries](https://gis.achdidaho.org/server/rest/services/ArcGIS_Hub/Official_ROW/MapServer/1), and a platted county road with Private=N within 5 m throughout. This adds 557 sections. Screen against private and restricted routes, including code 26, and nearby access agreements. Require 10 m of extra mapped coverage. Sampled public matches grew 100.23 miles and unknowns fell 95.39. A small portion of private matches moved to conflict. No existing classification was removed.

**Montana.** The 2024 federal inventory can now match multiple nonbranching [MDT sections](https://gis.mtmdt.us/server/rest/services/MDTGIS/MT_Statewide_Routes/MapServer/0) on the same route where the coordinates join exactly. Keep the full-line 10 m test and screen new matches against [MDT rejection points](https://gis.mtmdt.us/server/rest/services/MDTGIS/Fuel_Tax/MapServer/0) within 25 m. This adds 331 sections. Sampled public matches grew 231.82 miles and unknowns fell 231.37.

**Cautions.** A separate toggle loads 6,943 dated [MDT field notes](https://www.mdt.mt.gov/business/fueltax/allocations.aspx) from 2005–2025. Display selected access, gate, surface and missing-road reasons from Reject records. A mileage decision does not settle ownership, access or current conditions. Show nearby observations within 25 m on gap markers.

The [midpoint evidence report](id-mt-midpoints.csv) checks current Idaho pairs against the state BLM inventory and current pairs near public land or involving Forest Service routes in both states against the Forest Service open and closed road inventories. The report includes matches within 10 m of the midpoint and separately marks full coverage. Reference numbers are agency snapshot IDs. At 78 Idaho gaps the BLM file shows CLOSED for off-highway travel with non-BLM or unknown authority. Two Idaho warnings flag administrative use. In Montana 14 warnings flag nearby state closure records alongside Forest Service symbols for highway vehicles. Check current orders, maps, signs and permission. None of the midpoint checks alone authorizes a through route.

**Rebuild.** For the December pass, use the previous snapshot 2666fc09 and the county, pilot and federal source preparation above. Keep a fresh cache for changed agency releases. Run from the repository root with the Python GIS dependencies installed.

~~~sh
python scripts/connection_sources.py --fetch
python scripts/mt_observations.py
python scripts/north_road_review.py MT
python scripts/connection_sources.py ID
~~~

Review both plans, source counts, IDs and digests. Repeat the last two commands with --apply. Rebuild distance packs and terrain and rerun the mileage, coverage and connectivity checks. Generate the current endpoint CSV first, compare against the previous snapshot, then regenerate markers with the partial list. For a first run without a change report, start with an empty partial list. Other states' endpoint files must be from the same release if regenerating all states.

~~~sh
python scripts/review_road_gaps.py
python scripts/compare_road_connections.py 2666fc09d4b741187fd3967e018a7a44ac47b8b2
python scripts/review_road_gaps.py
python scripts/connection_midpoints.py
python scripts/annotate_road_midpoints.py
~~~

The comparison checks that each changed road tile retains its earlier features. Terrain checks sampled 48,069 shaded locations in Idaho and 100,021 in Montana.

### Idaho and Montana road ownership and crossing review, December 29, 2026

[Review all 1,104 points](id-mt-gap-records.csv). Each row describes an unconfirmed connection. The first map layer covers 473 gaps near sampled public land. The other layer covers 631 gaps, including locations where the earlier sample was inconclusive. The road evidence filter applies to either layer.

| State | Gap points | Matching road information | Road owner on a matching line | Of those, near public land | Nearby private road evidence | Vehicle cautions |
|---|---:|---:|---:|---:|---:|---:|
| ID | 870 | 196 | 78 | 52 | 29 | 94 |
| MT | 234 | 99 | 19 | 15 | 35 | 45 |

Counts overlap. Ten locations have both a public agency owner on a matching line and private road evidence nearby. Check both records. A crossing road, a parcel edge, a private driveway beside a public road or outdated mapping can all create ambiguity.

**Road records.** Check [Idaho road ownership](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/HPMS/MapServer/12), two-way facility and through-lane records with no end date and no location error. Use active [Montana State Library road centerlines](https://msl.mt.gov/geoinfo/msdi/transportation/), [2024 federal highway records](https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/HPMS_National_2024_FullJoin_FHWA/FeatureServer/0) from the earlier release and the published road tiles. Montana owner fields can be blank. Preserve the Montana GlobalID in the CSV. Current Idaho matches include 47 Forest Service records. Only call a road two-way in the Idaho notes when a matching facility and positive lane count share the route ID.

Compare a single continuous centerline with the straight gap between the existing endpoints in EPSG 5070. Require the full gap within 10 m of the centerline and the part between the two projected endpoints within 10 m of the gap. Its length must be 80–125% of the gap length. A point crossing, a large detour or two disconnected parts cannot qualify. Matching an inventory line does not prove that the same road continues or that the public can drive it. No interpolation, travel classification, remoteness calculation or existing warning changed. In the CSV, centerline records show source, ID, route and attribute value. Montana framework rows also include road class and access notes.

**Land records.** Query all polygons touching a 10 m buffer around the straight gap. [Idaho Lands](https://gis1.idl.idaho.gov/arcgis/rest/services/Portal/Idaho_Surface_Management_Agency/MapServer/0) returned a match at 866 locations. Use [the national BLM map](https://gis.blm.gov/arcgis/rest/services/lands/BLM_Natl_SMA_LimitedScale/MapServer) at the remaining four and all 234 Montana gaps. Preserve every matched category. The Idaho private land filter uses only explicit PRIVATE codes. BLM code PVT combines private and unknown. Neither land category establishes the road owner or an easement. References are snapshot IDs and may change on agency refresh.

**Structures.** Six Idaho points have a [2026 federal bridge record](https://www.fhwa.dot.gov/bridge/nbi/nbi_data_2026.cfm) within 25 m with a carried route ID matching an endpoint label. A nearby bridge can be shorter than the gap. Two points have a checked road-rail crossing within 20 m.

| State | Private crossings | Public crossings | Withheld for county, status or coordinate checks |
|---|---:|---:|---:|
| ID | 937 | 1,145 | 82 |
| MT | 1,549 | 1,330 | 91 |

The optional Railroad crossings layer requires an at-grade highway crossing in both the [FRA geographic inventory](https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_Railroad_Grade_Crossings/FeatureServer/0) and [current Form 71 inventory](https://data.transportation.gov/Railroads/Crossing-Inventory-Data-Form-71-Current/m2f8-22s6). Match the crossing ID, classification, state, county and coordinates within 0.00001 degrees. Require published records with crossingclosed equal to No and a point inside the named county. No live traffic status is available. A public crossing does not establish access along either approach.

**Reproduction.** Start with the preceding reviewed gap files, Montana framework archive, county boundary file and federal highway cache. Use a fresh output cache for a new agency snapshot. Run these manual commands in order. Review the resulting CSV and counts before release.

~~~sh
python scripts/gap_land.py
python scripts/gap_itd.py
python scripts/gap_records.py
python scripts/gap_bridges.py
python scripts/gap_crossings.py
python scripts/road_crossing_review.py --fetch
python scripts/annotate_gap_records.py
python scripts/test_gap_records.py
~~~

## Idaho and Montana vehicle restrictions · December 29, 2026

The [BLM Open](https://gis.blm.gov/arcgis/rest/services/transportation/BLM_Natl_GTLF_Public_Display/MapServer/0) and [Limited](https://gis.blm.gov/arcgis/rest/services/transportation/BLM_Natl_GTLF_Public_Display/MapServer/1) layers both contain restrictions. A seasonal flag alone has no calendar. The description field supplies the dates for 1,043 of [1,861 mapped sections](id-mt-blm-rules.csv). The counts refer to source line sections and can include multiple sections of one road.

| Area | Mapped sections | With calendar dates | Interpretation |
| --- | ---: | ---: | --- |
| Idaho | 1,494 | 813 | 305 motor vehicle windows, 158 closure windows, 319 partial-day limits, 9 Teton River no-entry limits and 22 dated over-snow exceptions |
| Montana | 367 | 230 | 229 closure windows and one dated game retrieval restriction. Authorization still applies to all 23 retrieval sections. |

At zoom 10 or closer, BLM travel rules use the selected travel date. Red means closed or restricted. Orange means check the hours, vehicle type or other limits. Purple appears only inside explicit all-motor-vehicle dates with no recorded access or additional mode restriction. All date ranges include both endpoints for screening. The May 1 sunrise cutoff and recurring morning and overnight restrictions get an hours warning. The 22 East Side of Teton Basin notes give over-snow dates despite a negative seasonal flag. These stay orange and disclose the discrepancy. Snow season without a start date remains undated. An opening window cannot establish permission on a connecting road. Check current orders, local signs and landowner permission.

The snapshot requires Idaho or Montana administration, BLM designation authority and a seasonal flag, specific user restriction or explanatory text. The lines must intersect the corresponding state's county outlines. One outside record and 19 lines under one meter were discarded. Each popup links to the agency record by GlobalID. The layer preserves the underlying evidence, classification, road-distance inputs and all 1,104 unconfirmed gaps.

### Ashland Ranger District

[Review the 15 affected Montana gaps](mt-ashland-road-gaps.csv) against the [Forest Service vehicle map](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer/4) and [Montana DNRC roads](https://gis.dnrc.mt.gov/arcgis/rest/services/DNRALL/Statewide_Roads/FeatureServer/2). Route 4094 has 21 Forest Service sections with passenger access marked open and 20 county sections with blank passenger, truck and high-clearance fields. The same year-round highway vehicle symbol appears on both. DNRC cites Forest Service Region 1 records for the nearby closures.

County jurisdiction matches the gap span at 12 Fifteen Mile markers and one Cow Creek marker. Two others touch a county section. Only three of the 14 nearby closure lines pass the whole-span test. At the junction with 40946 the closure is on 40946. A zero in a span column indicates nearby or partial evidence. A blank indicates no match for that source. The test requires a continuous line covering both endpoints and the gap within 10 meters, with a projected length between 80% and 125% of the gap and no detour beyond the tolerance. Jurisdiction does not establish road ownership or driving permission. The map links to these individual records by GlobalID and looks up nearby Forest Service road inventories by location because numeric object IDs changed.

To refresh manually, use fresh agency caches under the ignored out directory. Run these after the gap record annotations.

~~~sh
python scripts/blm_route_rules.py
python scripts/blm_rule_overlay.py
python scripts/ashland_gap_review.py
python scripts/test_blm_road_rules.py
~~~

## Idaho and Montana full-length road review · December 30, 2026

The [gap audit](id-mt-road-spans.csv) keeps all 1,104 markers. An alignment means one continuous line in a reviewed inventory follows the entire candidate within 10 m, including both ends, with a projected length between 80% and 125% of the separation. The projected section must stay in the same 10 m corridor. The review does not join separate features or grant permission. The map filters separate full-length matches from nearby evidence. No match means the checked files could not confirm a continuous line at that tolerance.

| State | Markers | Matching line | Matches near sampled public land | Private DNRC matches | Restriction matches | No single match |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Idaho | 870 | 233 | 148 | 0 | 64 | 637 |
| Montana | 234 | 114 | 90 | 10 | 12 | 120 |

The private DNRC test applies only in Montana. A restriction match includes a closed-road listing, administrative use, a vehicle-type limit, or a converted or decommissioned section. An Idaho off-highway closure from an agency without designation authority remains a caution. The geometry check includes earlier centerline matches, both states' Forest Service road and motor vehicle inventories, Idaho BLM and ITD local roads, and Montana DOT, mileage and DNRC layers. A mileage decision alone cannot establish a legal route. Source fields and identifiers are in the audit and [earlier records](id-mt-gap-records.csv).

### Montana private roads

The [DNRC statewide road inventory](https://gis.dnrc.mt.gov/arcgis/rest/services/DNRALL/Statewide_Roads/FeatureServer/2) returned 14,996 records with a private system or private jurisdiction code. Require an existing USFS MVUM Plus record with both a private system and an explicit private or named timber-company jurisdiction and no affirmative public-use field. The [screening report](mt-private-road-review.csv) covers the 13,539 eligible records. Of these, 8,580 passed. Withhold 25 short or outside lines, 447 overlaps with public, county-numbered or conflicting lines, 644 duplicates and 3,843 near agreements, easements or trust land. Check 3 m samples against the 10 m corridor and withhold overlap of 20 m or half the line, whichever is shorter. A listed private road may have a public right of way. The ten private matches at gaps include five plotted lines, three with conflicting public evidence and two held for access review. All ten retain a warning.

The added linework totals 4,254.73 source miles. In the independent [USGS comparison](roads-mt.csv) private matches increased 1,196.73 mi, conflicts increased 0.52 mi and unresolved mileage fell 1,117.34 mi. Source miles can include roads absent from the national file. No verified vehicle line or terrain mask changed.

### Idaho off-highway vehicle designations

The [Idaho BLM inventory](https://gis.blm.gov/idarcgis/rest/services/transportation/BLM_ID_Ground_Transportation_Linear_Features_GTLF/MapServer/0) contributes 1,308 additional sections to BLM travel rules. Layer id in the [audit](id-mt-blm-rules.csv) identifies this source. Require public distribution, BLM designation authority, a closed OHV designation and intersection with Idaho. Discard 23 sections under one meter. These are vehicle restrictions on roads, trails and other inventoried lines. They establish neither ownership nor blanket closure to all uses.

For 39 Stinking Springs records the [2026–27 field office notice](https://www.blm.gov/press-release/stinking-springs-and-egin-areas-seasonal-winter-closure-provides-protection-and) starts the human-entry closure December 15, superseding the older December 1 text. Check the May 1 reopening time. The winter notice is not projected to later years. The underlying OHV designation remains visible. A separate review of 2,613 platted private ACHD records found no additional sections passing the overlap and location checks.

### Refresh

Use fresh source caches after earlier gap annotation and the Ashland review. Run the private line preview and compare the counts and digest before applying it. Rebuild the Montana mileage report and coverage. Re-run the point annotations after rebuilding earlier markers.

~~~sh
python scripts/agency_road_snapshot.py
python scripts/blm_rule_overlay.py
python scripts/review_private_spans.py MT ID
python scripts/review_private_spans.py MT --apply
python scripts/audit_road_miles.py MT
python scripts/road_coverage.py
python scripts/fetch_span_records.py
python scripts/review_road_spans.py
python scripts/test_road_spans.py
~~~

### Idaho road end records · December 30, 2026

The [endpoint review](idaho-road-ends.csv) matched 1,049 approach records at 573 existing gap markers, including 118 near sampled public land. Match [ITD ownership](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/HPMS/MapServer/12) by the original object number, route ID and distance within 3 m of the actual endpoint. Require an active section with no reported location error. For 540 markers the [ITD road names](https://gisp.itd.idaho.gov/server/rest/services/GDWarehouse/RoadNetwork_Other/MapServer/3) layer provides at least one unambiguous primary name on that route within 3 m. Retain the agency spelling and the original route code. A shared name or owner at the two ends cannot authorize travel across the gap.

Two previously unconfirmed ownership spans on Pole Line Road in Twin Falls County and West New Hope Road in Ada County consist of adjoining local-agency ownership records. Require the same route ID and owner, touching route measures within 0.0000001 mile, exact endpoint joins into a single simple line, both ends within 3 m and the original full-length corridor test. These two already had a single mapped line from another layer. They raise the Idaho full-span owner count from 78 to 80. Both are outside the near-public sample. The 347 matching lines across Idaho and Montana, 1,104 warning positions and public vehicle classifications remain unchanged.

Run python scripts/idaho_gap_ends.py --fetch after the span review, using the new ITD ownership cache from scripts/fetch_span_records.py. Check the endpoint file, review ownership changes and run the road tests before release.

## Road bends, adjoining sections and federal route ends · December 31, 2026

The [route review](id-mt-gap-routes.csv) adds evidence at 201 Idaho and 113 Montana markers. Rows are observations and multiple rows can apply to one point. All 1,104 warnings remain. No road was drawn across a gap. No road tile, access class, public vehicle distance, score or ownership count changed.

The earlier 10 m test measured proximity to a straight line. It missed roads that bend between the two ends. For the remaining gaps, look for a single continuous agency line, project both ends within 3 m and examine only the section between the projections. Require a simple section whose length is 90–120% of the straight distance, with no backtracking over 0.1 m along that axis. Limit the maximum offset to the smaller of 45 m and 22% of the gap length. These are conservative screening choices in EPSG:5070. Geometry alone cannot settle access.

- 19 Idaho and 14 Montana gaps have curved matches. This includes 29 near sampled public land. Of 473 near public land, 238 match the original test, 29 have curved matches and 206 have no single matching line. State ownership on a bend is described separately from the earlier straight-line ownership test.
- [Flathead County](https://maps.flathead.mt.gov/server/rest/services/IMA/Transportation/MapServer/7) and [Missoula County](https://gis.missoulacounty.us/arcgis/rest/services/Base/Base/MapServer/21) supplied 18 matching designations. The county records list 13 public, two private and three unknown. Require matching county and active status for Missoula. Exclude Forest Service road classes from both counties. A county status covers its own section. A nearby private warning may refer to a different road.
- Flathead lists Rogers Lane and Spring Creek Drive as private. [Montana DNRC](https://gis.dnrc.mt.gov/arcgis/rest/services/DNRALL/Statewide_Roads/FeatureServer/2) lists three additional bends under private jurisdiction at Stemple Pass N1, Willow Cr - Bear Park and Horseshoe Fraction-Not Needed. Apply the same private record criteria as the span review. Verify easements and agreements separately.
- At four additional markers, exactly touching sections tell part of the story. The [Idaho BLM](https://gis.blm.gov/idarcgis/rest/services/transportation/BLM_ID_Ground_Transportation_Linear_Features_GTLF/MapServer/0) sections between the ends of routes 30263 and 30351 are outside BLM authority. Montana shows an Upper Denver motorized closure on one piece and no jurisdiction on two Frontage Road pieces. Keep these separate from single-line matches.
- 507 federal road ends at 286 markers match an agency line endpoint within 1 m. Require a unique qualifying record on the same source layer and a line of at least 30 m. Require the original road name and Forest Service jurisdiction for vehicle map records. Require a BLM designation, public distribution, all motor vehicles and no listed access or seasonal restriction for BLM approaches. A shared number on both sides cannot establish permission between them.

The [Forest Service motor vehicle map](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MVUM_02/MapServer) reissued 192 road and two trail GlobalIDs. Across the 322 referenced Forest Service sections, the route identifier, mileposts and other non-ID attributes matched and all geometries were within 0.5 m of the saved lines. Links use the route control number and both published mileposts with a tolerance of 0.0001 mile for decimal rounding. All 322 matched uniquely. Keep the snapshot IDs for auditing.

After the full-span and road-end reviews, run `python scripts/fetch_gap_counties.py` then `python scripts/review_gap_routes.py` against the same snapshot. On refresh recheck agency links, route measures and geometry before release. Do not reuse stale source IDs across inventories.

## January 1, 2027 · Private crossings and gap records

[Idaho Parks and Recreation](https://www.arcgis.com/home/item.html?id=5a08280a853b41b69115a3fc0abbd2bc) explicitly flags passage over private ground as unverified on 764 route records. The [Idaho crossing review](id-private-crossings.csv) retains the 763 that intersect Idaho counties. Their source geometries total about 368 miles, including 719 sections categorized as other road and 44 trail or width-limited sections. These miles may overlap other sources. The orange dashed overlay is separate from private ownership, verified public access, the USGS coverage comparison and road distance calculations.

Of 2,068 candidates returned by the jurisdiction or narrative search, 1,304 lack the required combination of private jurisdiction and one of the reviewed warnings. This excludes records with a named easement, uncertain approaches to a different route or no statement of access. Blank access evidence is inconclusive. Tap the line to check the state record, including the original warning. Line color alone does not settle access.

The [gap audit](id-mt-gap-access.csv) adds evidence at 117 Idaho and 19 Montana markers, preserving the existing 1,104 warnings and all previous road evidence.

- The Idaho route layer adds 14 straight and four curved matches near sampled public land. The [Lewis and Clark County road layer](https://helenamontanamaps.org/arcgisadp/rest/services/OpenData/ODRoads/MapServer/1) adds the bend on Banner Creek Road. Its purpose is emergency response and addressing. Neither source confirms a right to drive. Use the same geometry criteria as the earlier reviews, on one simple line at a time. Of 473 near-public gaps, 286 have a matching line and 187 lack one (144 Idaho, 43 Montana).
- At 32 markers a [Forest Service road right of way](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_RightofWay_01/MapServer/0) polygon overlaps the straight comparison line. Exclude rail and trail rights and records with an expiration date. At 18 of those markers, [MAPLand](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_MAPLandEasement_01/MapServer/0) also shows an easement. The layers can describe the same instrument. Never add the counts. A full overlap requires the polygon to cover the entire line. For any overlap require at least 10 m and at least 20% of the straight line inside a half-meter inward buffer. These areas do not establish the alignment of a road, the beneficiaries or permitted uses. Check the referenced case or recorded terms.
- At three near-public markers the [Forest Service trail inventory](https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_TrailNFSPublish_01/MapServer/0) places a nonmotorized land trail along the gap. Snow trails and simple crossings are excluded. A trail alone cannot confirm vehicle access or close a separate road.

For a manual refresh use fresh snapshot folders in `scripts/fetch_gap_access.py`. Check the Idaho symbol renderer, route notices and agency identifiers. Run that script, then `scripts/idaho_private_crossings.py` and `scripts/review_gap_access.py` after the earlier route checks. Compare geometry, designations, case references and application links before releasing changes.

## Community road reports in Idaho and Montana

The optional map layers use the December 31, 2026 snapshot from Geofabrik ([Idaho](https://download.geofabrik.de/north-america/us/idaho.html), [Montana](https://download.geofabrik.de/north-america/us/montana.html)). © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived data under [public/community-roads](../public/community-roads) is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Each state manifest links to the license and lists the files. Each file named by a tile key plus `.json.gz` contains a gzipped JSON array of GeoJSON features. Deduplicate neighboring tiles by kind, source_id and part (default 0). Links open the current OSM way or node, which may have changed since the snapshot.

| State | Segments with an access limit or condition | Of those, private access | Barriers on roads | Of those, locked or limited | New line matches near public land | Other new matches | Still unmatched near public land |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ID | 52,952 | 46,470 | 4,795 | 412 | 24 | 7 | 120 |
| MT | 19,364 | 17,665 | 1,977 | 322 | 4 | 2 | 39 |

These are separate community observations. A road may have many segments and a barrier may also appear in an agency layer. No changes to ownership, public access classification, coverage mileage, routing or scores follow from these reports. Check permissions, current travel rules and signs. Absence of a report says nothing about access.

- Dashed purple sections show the part of a single mapped road that passed the same straight or curved line checks at a previously unmatched agency gap. There are 23 straight matches and 14 bends. All 1,104 warnings remain. The agency-only filter still finds 187 unmatched near public land. Of these, 28 have community geometry, including 13 in Owyhee County and two in Lincoln County, Montana. The map draws no inferred connector.
- Dashed red sections flag [access restrictions](https://wiki.openstreetmap.org/wiki/Key:access) for cars. Check motorcar, motor_vehicle, vehicle, then access, using the most specific reported mode. A conditional tag at that level triggers a warning without evaluating the condition. Driveways, parking aisles, alleys, drive-throughs and emergency access service roads with those tags are excluded. Private access describes a restriction reported by a mapper. It cannot establish who owns the road.
- A barrier must share a node with a selected road. Gate location alone cannot establish closure. Red markers have a reported [lock](https://wiki.openstreetmap.org/wiki/Key:locked) or an access rule. The 61 Idaho and 104 Montana lock reports can overlap other limits.

For a manual refresh put the two state extracts in `out/osm33/{idaho,montana}.osm.pbf` and use the same county boundaries as the mileage audit. Run `scripts/extract_community_roads.py` with osmium 4.4 and the existing GIS dependencies, then `scripts/build_community_roads.py` into clean output directories. Check counts, dates, boundary clipping, source tags and links. Refresh the snapshot date in map controls, popups and tests and version the tile URLs on changes.

## Second review of gaps near public land

The [site-by-site audit](id-mt-gap-context.csv) covers all 187 near-public markers without a single agency match after the first route review. The [separate ODbL lookup](../public/community-roads/gap-index.json) identifies 28 of these with community geometry. The table excludes those 28 to avoid counting them twice. The map's “No agency or community match” filter shows the last three columns together.

| State | Reviewed | Additional matching route | Possible bend only | Road near the middle, no match | No road found near the middle |
| --- | ---: | ---: | ---: | ---: | ---: |
| Idaho | 120 | 6 | 17 | 41 | 56 |
| Montana | 39 | 4 | 1 | 21 | 13 |

Among these 159, the new review finds 100 pairs of separate mapped road ends and 33 possible water or rail crossings. Those counts overlap. Seven of the ten additional matches require adjoining sections. Two of the ten were previously noted as adjoining records but had no single matching line. Of the other 28 community matches, eight now have an agency match too. Across all 473 near-public markers this gives 304 agency matches, 20 additional community matches and 149 unmatched. None of these classifications grants access. Warnings, road colors and scores remain unchanged.

- Compare dated [Census county lines](https://www2.census.gov/geo/tiger/TIGER2025/EDGES/) with [USGS roads and rail](https://carto.nationalmap.gov/arcgis/rest/services/transportation/MapServer), [USGS water areas](https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer), BLM and the earlier agency records. USGS linework includes older snapshots of Census and Forest Service data. Sources can share geometry. Census codes describe map features. The audit retains identifiers and omits address ranges.
- Use the existing straight and curved route tests. Within one layer, merge only lines whose endpoints touch exactly, stopping at branches. Check the contributing sections against the actual projected subline. On Gem-Wash Road seven touching sections of Idaho route 15745AFD000 with consecutive measures all list the Forest Service as owner. The town highway records at the ends are separate. A possible bend must pass within 10 m of both ends, have length 90–150% of the gap, stay within 40% of its length and 90 m, and avoid backtracking more than 1 m between vertices. It does not count as a match.
- Without a match or possible bend, check for a road within 10 m of the middle half of the comparison line. A pair of ends requires a different isolated section at each end on the same map, each at least 20 m long, terminating within 5 m, no second section within 10 m and a point 15 m back outside the 10 m corridor. These tests cannot rule out other roads or establish that a road ends on the ground.
- Check the middle 80% against mapped rivers, water bodies, Census streams, canals and railroads and USGS rail lines. This tests a straight line between two points. It cannot establish an actual crossing or bridge. The USGS flowline service returned records or an empty result for all 187 agency gaps after retrying 28 unavailable responses. An empty result cannot rule out a stream or seasonal water. Compare the permanent ID printed beside water links with the returned record because object numbers can change.
- Sample the existing Idaho Lands and BLM surface management layers at 25%, 50% and 75% of the straight gap. All three returned private land at 76 Idaho gaps and private or unknown land at 23 Montana gaps. Four Idaho gaps lack at least one sample. These points establish neither continuous land coverage nor road ownership. No road is marked private from these samples.

For a manual refresh, start with the previous route and community builds and clean output folders. Run `scripts/fetch_gap_context.py`, `scripts/gap_county_edges.py`, `scripts/gap_management_samples.py`, `scripts/gap_flowlines.py`, `scripts/review_gap_context.py`, then `scripts/community_gap_index.py`. Verify referenced IDs, agency status and exceptions in the CSV and test the map filters before release.

## Idaho and Montana aerial review

The [photo browser](/road-photos/review.html) covers the 149 near-public-land gaps with no agency or community match in this review. The map offers the same three photo filters and opens each record from the gap popup. Neither the road classifications nor the match criteria use these observations.

| State | Track visible | Apparent separation | Unclear in photo |
| --- | ---: | ---: | ---: |
| Idaho | 25 | 29 | 60 |
| Montana | 3 | 6 | 26 |

A visible track is a lead for checking route alignment. Apparent separation means features such as a field, buildings or water appear between approaches. It cannot prove a dead end. Shadows, trees, resolution, alignment error and changes since capture can obscure connections. No photo establishes ownership, permission, an easement, current conditions or vehicle suitability.

USDA National Agriculture Imagery Program (NAIP) imagery comes from [INSIDE Idaho 2023](https://www.insideidaho.org/arcgis/rest/services/imagery/idaho_2023/ImageServer) for 113 locations, [INSIDE Idaho 2021](https://www.insideidaho.org/arcgis/rest/services/imagery/idaho_2021/ImageServer) for one Kootenai County site where the 2023 export was blank, and [Montana State Library 2025 provisional imagery](https://msl.mt.gov/geoinfo/data/Aerial_Photos/NAIP_2025) for 35 locations. Each north-up image is the original 600 × 600 JPEG export for the square around the two road ends, at least about 130 m wide. Rings mark projected road ends, with no inferred line between them.

Keep the manual notes and reviewed JPEG hashes in `docs/id-mt-gap-photos.csv`. Run `python scripts/gap_photos.py` to reconcile the keys against the gap and community reviews, check hashes and project the endpoints. Use `--fetch-missing` only for absent files. If a server returns different pixels or encoding, inspect the image before updating the record. Run `node node_modules/tsx/dist/cli.mjs scripts/gap-photo-review.ts` to refresh the source links, map notes and standalone offline copy in `out/`. Offline viewing includes photos and observations. Opening external agency records requires internet access. Run `tests/gapPhotos.test.ts` with the road checks after any data change.

### Montana antelope district 620, January 2027

See the [district review](montana-a620-access-pilot.md) for the additional Montana DOT and federal ownership checks, refuge vehicle rules, road sections withheld and rebuild order. The same clipped sections appear on overlapping unit maps. No statewide change was made to the missing-lane rule.
