# Oregon terrain explorer

Oregon uses ODFW wildlife management units and the separate deer hunt areas introduced in 2026. The selected boundary is used for its terrain layers; overlapping deer areas and wildlife units are not mixed. BLM surface management is used for the 100 m public-managed terrain mask. Public management does not establish legal access; tribal land, military land, national parks, refuges and unclassified land are excluded from terrain highlights.

USGS route observations come from the verified live National Map transportation service or its February 2026 statewide road archive; in archive-based areas, roads outside Oregon may not appear. BLM and Forest Service mapped motorized routes are included. Fire perimeters are NIFC/WFIGS for 2010–2026; drought is dated 2026-11-24, and the nearest SNOTEL observation is dated separately. NOAA modeled snow is a separate live overlay. These layers do not change hunt scores.

To rebuild, obtain the Oregon and BLM inputs described in `or_build_land.py`, convert them using `or-terrain-convert.py`, download the USGS road archive with `download_terrain_roads.py Oregon`, run the state wildfire and weather download scripts, then run the Oregon pilot, images and package scripts. The package validates every area, source and image hashes, land acreage and weather dates. These scripts do not access a database.
