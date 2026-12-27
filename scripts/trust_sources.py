from forest_sources import EASEMENT
from fetch_state_road_sources import fetch_source,IDFG_ACCESS
from concurrent.futures import ThreadPoolExecutor

TRUST=('mt_trust','https://gis.dnrc.mt.gov/arcgis/rest/services/TLMD/AccessMap/MapServer/1',
       "Access_Type='Public Access - Eased Road' AND Verified='YES'","TractID,Access_Type,Verified,DocNo,Verified_Method")
LEGACY=('id_legacy',IDFG_ACCESS+'/4',"Status='Acquired'",'Project,Status,County')
PETITION=('lincoln_old','https://services.arcgis.com/M8seqoJdDgYgyFge/arcgis/rest/services/AddressRoadParcelESN/FeatureServer/1',
          '1=1','STREET,STATUS,Ownership,Rd_Petitio,Rd_Petit_1,R_W_Width,Ease_Width')
BONNER='https://cloudgisapps.bonnercountyid.gov/server/rest/services/Map_Services/Transportation_Public/MapServer/'
OWNERS=('bonner',BONNER+'7','1=1','st_name_full,owned_by,road_id')
MAINT=('bonner_maint',BONNER+'4','1=1','st_name_full,maint_by,RMID')
TIMBER=IDFG_ACCESS.replace('Access/MapServer','Large_Tracts_Access_Agreements/MapServer')
ROUTES=('id_timber_road',TIMBER+'/0','1=1','Name,Surface,ACCESSSTAT')
TRACTS=('id_timber_area',TIMBER+'/1','1=1','Access,Partnership,AgreementWith')
SOURCES={'ID':[EASEMENT,LEGACY,OWNERS,MAINT,ROUTES,TRACTS],'MT':[TRUST,PETITION]}
if __name__=='__main__':
    with ThreadPoolExecutor(4) as pool:
        jobs=[pool.submit(fetch_source,state,spec) for state in SOURCES for spec in SOURCES[state]]
        for job in jobs:
            job.result()
