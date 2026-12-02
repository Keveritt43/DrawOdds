# Nevada terrain explorer

Nevada uses current NDOW hunt unit boundaries and BLM surface management, with separate 100 m terrain and conditions layers. The BLM source is collected across Nevada and neighboring administrative offices: land inside a Nevada unit may be administered from another state. Public management does not establish legal access; tribal land, military land, national parks, refuges and unclassified land are excluded from terrain highlights.

USGS route observations come from the February 2026 Nevada road archive or the verified live National Map transportation service; in archive-based areas, roads outside Nevada may not appear. BLM and Forest Service mapped motorized routes are included. Fire perimeters are NIFC/WFIGS for 2010–2026; drought is dated 2026-11-24, and the nearest SNOTEL observation is dated separately. NOAA modeled snow is a separate live overlay. These layers do not change hunt scores.

To rebuild, run `nv-terrain-convert.py` to fetch and validate the agency boundaries and land inputs, download the USGS road archive with `download_terrain_roads.py Nevada`, run the state wildfire and weather download scripts, then run the Nevada pilot, images and package scripts. The package validates every unit, source and image hashes, land acreage and weather dates. These scripts do not access a database.
