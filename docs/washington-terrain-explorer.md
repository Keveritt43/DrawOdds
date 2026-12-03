# Washington terrain explorer

Washington uses WDFW GMUs and the selected overlapping deer, elk, moose, sheep or goat hunt area where applicable. BLM surface management is used for the 100 m public-managed terrain mask. Public management does not establish legal access; tribal land, military land, national parks, refuges and unclassified land are excluded from terrain highlights.

USGS route observations come from the verified live National Map transportation service or its February 2026 statewide road archive; in archive-based areas, roads outside Washington may not appear. BLM and Forest Service mapped motorized routes are included. Fire perimeters are NIFC/WFIGS for 2010–2026; drought is dated 2026-11-24, and the nearest SNOTEL observation is dated separately. NOAA modeled snow is a separate live overlay. These layers do not change hunt scores.

One 2026 fire record (OBJECTID 62096) had zero reported acres, collapsed to a line in the source snapshot, and was no longer available when refetched. It has no mapped area to display and is recorded in the fire provenance as omitted.

To rebuild, obtain the cached WDFW and BLM inputs described in `wa_build_land.py` and `wa_build_msg_land.py`, convert them with `wa-terrain-convert.py`, download the USGS road archive with `download_terrain_roads.py Washington`, run the state wildfire and weather download scripts, then run the Washington pilot, images and package scripts. The package validates every area, source and image hashes, land acreage and weather dates. These scripts do not access a database.
