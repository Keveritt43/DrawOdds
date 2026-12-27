"""Manual Idaho state supplements. Fetch to a fresh cache for a new release."""
from fetch_state_road_sources import ITD, fetch_source
BLM_ID='https://gis.blm.gov/idarcgis/rest/services/transportation/BLM_ID_Ground_Transportation_Linear_Features_GTLF/MapServer/0'
LOCAL=ITD+'/LocalRoadInventory/MapServer'
FULL=('ALL_MOTO_VEH','STRT_LGL_VEH','TECH_VEH_SHARED')
SPEC=('id_blm_full',BLM_ID,
      "PLAN_OHV_ROUTE_DSGNTN='OPEN' AND PLAN_ALLOW_MODE_TRNSPRT IN "+str(FULL)+" AND PLAN_ACCESS_RSTRCT='NONE' AND PLAN_SEASON_RSTRCT_CODE='NO'",
      'ROUTE_PRMRY_NM,PLAN_ALLOW_MODE_TRNSPRT,PLAN_ACCESS_RSTRCT,PLAN_SEASON_RSTRCT_CODE,PLAN_OHV_ROUTE_DSGNTN,PLAN_ROUTE_DSGNTN_AUTH')
if __name__=='__main__':
    fetch_source('ID',('id_district',LOCAL+'/3','1=1','LHDistrictID,LHDistrict,HDJName,County,Co_or_HD'))
    fetch_source('ID',SPEC)
