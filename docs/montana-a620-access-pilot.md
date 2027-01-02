# Montana antelope district 620 access pilot

This pilot uses the 2026 FWP antelope district 620 boundary, not deer/elk district 620. `scripts/mt-a620-access-build.py` queries official source IDs, fetches all records, verifies ID completeness, clips to that boundary, and records counts and SHA-256 in `data/mt-a620-access-meta.json`. No production database writes or synchronization are involved. The snapshot is dated and is not automatically refreshed.

FWP's Block Management MapServer supplies agency-drawn boundaries, access roads, closed and game-retrieval roads, sign-in/parking points, and restriction polygons. The map features are from the same FWP published mapping system as the property PDFs; they are not digitized guesses. Clickable records link to the property's original FWP PDF where supplied; point and restriction PDF links are matched by the FWP region and BMA number, never by name alone. Features are clipped to the district; related access outside the boundary may not appear. FWP's 2026 Little Big Warm Ranch BMA #22 PDF was compared with GIS categories: sign-in boxes, parking, access roads, safety and weapon restriction areas occur in both. The PDF also sets specific permission and motorized-use conditions; BMA route or point display must never imply general entry, all-species permission, or a continuously accessible route. Some BMAs may not allow antelope hunting; users must check each PDF and the current FWP guide and amendments.

Montana's statewide centerline inventory supplies additional roads, clearly marked access unknown. Its current district-620 snapshot records 2,576 roads but leaves `Access` and `Ownership` blank throughout, so those records cannot be promoted to public or private. Explicitly private/restricted state records, if added by future refresh, are separated and default off. Optional BLM motorized route records and BLM MAPLand easements are distinct layers; BLM OHV classification is not blanket public-access or road-closure proof. The sources do not guarantee network connectivity, legal rights across private land, or full road coverage.

Montana DNRC's statewide roads inventory also combines Census, state library and DNRC road sources. Its 4,461 district records are presented as unverified inventories, not public routes. Rows labelled residential, restricted, closed or private by the source are separated and hidden by default. Other rows may still cross private property; source status alone cannot establish a complete legal route.

Source pages: https://fwp.mt.gov/hunt/access/blockmanagement/guide-maps ; https://gisservice.mt.gov/ArcGIS/rest/services/msdi_transportation_map_v1/MapServer/0 ; https://www.blm.gov/programs/recreation/recreation-programs/travel-and-transportation/public-lands-access-data .

### Public road evidence

Montana DOT state-maintained routes and open BLM public motorized roads are blue. The FWP Block Management routes retain their property-specific designations. After rebuilding the base snapshot, run `python scripts/access-public-road-supplement.py montana` to add the verified highway and county sources and update the snapshot hashes. Gray is access unknown and pink is an agency private-road record. Source records can overlap.

### District road review, January 2, 2027

The original national highway import required positive federal through-lane counts. Many Montana local roads have no count in that field even when MDT maps the lanes. The state library's blank ownership fields are unchanged.

For this district the separate review takes 2024 [federal inventory](https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/HPMS_National_2024_FullJoin_FHWA/FeatureServer/0) two-way roads in functional classes 6 and 7 with no restriction flag, missing federal lane count and [ownership codes](https://www.fhwa.dot.gov/Policyinformation/hpms/fieldmanual/page05.cfm) 2, 4, 68 or 69. Both MDT statewide routes and valid travel mileage must cover the full in-district section within 10 m on the same route ID, using nonseasonal roads with positive lane counts. MDT splits must connect within 5 cm. [Travel mileage alone does not establish a public right](https://mdt.mt.gov/business/fueltax/docs/open-to-public-travel-routes.pdf). Rejections, ineligible lines, private and restricted road overlaps, and FWP closed and retrieval routes screen the results. The review cuts back lines 10 m from FWP closed or access-restricted areas. Weapons-only restrictions remain on the map.

[Fish and Wildlife Service roads](https://services.arcgis.com/QVENGdaPbd4LUkLV/arcgis/rest/services/FWS_HQ_Roads_Public/FeatureServer/59) must explicitly allow public access. Only the [Bowdoin auto tour](https://www.fws.gov/refuge/bowdoin/visit-us/rules-policies) and qualifying Charles M. Russell and UL Bend routes are included. Compare the latter against the [refuge guide](https://www.fws.gov/sites/default/files/documents/2024-03/2024-cmr-guide-map.pdf) using the georeferenced line styles. At least 98% of samples must be within 60 m of a mapped road. Screen for seasonal or private styles separately. This tolerance accounts for the scale of the overview map and never supplies geometry. Eleven records stay gray with warnings for seasonal limits, the [Duval Bridge closure notice](https://www.fws.gov/press-release/2024-08/duval-bridge-closure) or impassable approaches. Check [current rules](https://www.fws.gov/locations/charles-m-russell-national-wildlife-refuge/rules-and-policies) and signs.

[Reviewed sections](mt-a620-road-review.csv) include 428 county or city, 235 BLM, 22 Reclamation and 47 refuge public records. Do not sum overlapping agency lines to report coverage. The [USGS-based audit](roads-mt.csv) matches 876.52 of 2,652.99 sampled miles to public evidence, previously 121.01. It leaves 1,682.84 unknown, 91.48 private-code only, 2.14 signed only and 0.02 in conflict at short overlaps. The connectivity check found 13 same-record breaks and two different-name pairs in or touching the district. No connectors were drawn. No prior photo review points fall inside.

After the base layers, run these commands with the road GIS dependencies, PyMuPDF and a fresh out/mt40 cache. Check the guide hash, agency IDs, preview CSV and plan before applying. The two outputs use the same records for regional tiles and the low-zoom phone overview.

```
python scripts/fetch_mt_a620.py
python scripts/mt_a620_roads.py
python scripts/mt_a620_roads.py --apply
python scripts/audit_road_miles.py MT
python scripts/road_coverage.py
python scripts/audit_road_connectivity.py MT
npx tsx scripts/select-road-terrain-features.ts
python scripts/build-road-terrain.py mt
python scripts/pack_remote_roads.py mt
python scripts/check_road_shading.py MT
```

The reviewed SHA-256 for the decisions and tiled features was `8c039a1becbca8e5a78cea28ec405277693e2cc5d69dbbaac9ccebd06304cfa9`. Preserve the snapshot and recheck the decisions if any source changes.
