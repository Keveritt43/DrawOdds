# New Mexico terrain explorer

New Mexico uses its NMDOW GMU boundaries and BLM surface management, with separate 100 m terrain and conditions layers. Public management does not establish legal access; tribal land, military land, national parks, refuges and unclassified land are excluded from terrain highlights.

USGS route observations come from the verified live National Map transportation service or its February 2026 statewide road archive; in the archive-based areas, roads outside New Mexico may not appear. BLM and Forest Service mapped motorized routes are included. Fire perimeters are NIFC/WFIGS for 2010–2026; drought is dated 2026-11-24, and the nearest SNOTEL observation is dated separately. NOAA modeled snow is a separate live overlay. These layers do not change hunt scores.

To rebuild, obtain the cached NMDOW and BLM input files described in `nm_build_land.py`, download the USGS road archive with `download_terrain_roads.py New_Mexico`, run the state wildfire and weather download scripts, then run the New Mexico pilot, images and package scripts. The package validates all GMUs, source and image hashes, land acreage and weather dates. These scripts do not access a database.
