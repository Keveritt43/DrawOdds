# Arizona terrain explorer

Arizona uses Arizona Game and Fish unit boundaries and BLM surface management, with separate 100 m terrain and conditions layers. Public management does not establish legal access; tribal land, military land, national parks, refuges and unclassified land are excluded from terrain highlights.

USGS route observations come from the verified live National Map transportation service or its February 2026 statewide road archive; in archive-based areas, roads outside Arizona may not appear. BLM and Forest Service mapped motorized routes are included. Fire perimeters are NIFC/WFIGS for 2010–2026; drought is dated 2026-11-24, and the nearest SNOTEL observation is dated separately. NOAA modeled snow is a separate live overlay. These layers do not change hunt scores.

To rebuild, obtain the cached Arizona and BLM input files described in `az_build_land.py`, convert the inputs using `az-terrain-convert.py`, download the USGS road archive using `download_terrain_roads.py Arizona`, run the state wildfire and weather download scripts, then run the Arizona pilot, images and package scripts. The package validates all units, source and image hashes, land acreage and weather dates. These scripts do not access a database.
