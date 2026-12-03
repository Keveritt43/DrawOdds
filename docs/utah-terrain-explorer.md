# Utah terrain explorer

Utah uses the selected Utah Division of Wildlife Resources hunt boundary. Overlapping boundaries are kept distinct. BLM surface management is used for the public-managed terrain mask. Most areas use approximately 100 m cells; especially large boundaries use coarser cells, with the resolution shown on the page. Public management does not establish legal access; tribal land, military land, national parks, refuges and unclassified land are excluded from terrain highlights.

USGS route observations come from the verified live National Map transportation service or its February 2026 statewide road archive; in archive-based areas, roads outside Utah may not appear. BLM and Forest Service mapped motorized routes are included. Fire perimeters are NIFC/WFIGS for 2010–2026, fetched 2026-12-02 over an extent covering the western border-crossing boundary; drought is dated 2026-11-24, and the nearest SNOTEL observation is dated separately. NOAA modeled snow is a separate live overlay. These layers do not change hunt scores.

To rebuild, obtain the cached Utah and BLM inputs, download the USGS road archive with `download_terrain_roads.py Utah`, run the state wildfire and weather download scripts, then run the Utah pilot, images and package scripts. The package validates every boundary, source and image hashes, land acreage and weather dates. These scripts do not access a database.

Boundary 841: an independent equal-area intersection of the source surface-management parcels with the DWR boundary gives approximately 4,092 acres of eligible public-managed land. The terrain grid gives 4,091 acres; the existing statewide land summary gives approximately 2,970. The package checks this boundary against the vector result. The existing land summary and dependent scores were not changed in this terrain release.

DWR boundaries 847 and 848 were checked for exact topological equality and identical projected bounds. Boundary 848 reuses 847's validated source inputs and terrain result, with its own boundary identifier; no data was borrowed for boundaries with different geometries.
