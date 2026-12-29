import json
import unittest
from pathlib import Path
from audit_road_connectivity import candidates, label, sh


class RoadReview(unittest.TestCase):
    def test_ends(self):
        a=sh.LineString([(0,0),(100,0)])
        b=sh.LineString([(150,0),(250,0)])
        self.assertEqual(len(list(candidates([a,b]))),1)
        for roads in ([],[a],[a,b,sh.LineString([(125,-30),(125,30)])],
                      [a,b,sh.LineString([(100,0),(150,0)])],
                      [a,sh.LineString([(150,0),(150,100)])]):
            self.assertEqual(list(candidates(roads)),[])
        self.assertEqual(label({'name':'  '}),'')
        self.assertEqual(label({'name':' ','RouteID':' 12 '}),'12')

    def test_missing_restriction_is_not_explicit_none(self):
        from merge_hpms_west import vehicle
        road=dict(kind="blm_public_road", PLAN_OHV_ROUTE_DSGNTN="Open",
                  PLAN_SEASON_RSTRCT_CODE="NO", PLAN_ALLOW_MODE_TRNSPRT="ALL_MOTO_VEH")
        self.assertEqual(vehicle(road),1)
        self.assertEqual(vehicle(dict(road,PLAN_ACCESS_RSTRCT=None)),1)
        self.assertEqual(vehicle(dict(road,PLAN_ACCESS_RSTRCT="NONE")),0)
        self.assertEqual(label({"name":"Unknown"}),"")
        self.assertEqual(label({"name":"NO NAME"}),"")

    def test_barriers(self):
        features=json.loads(Path('public/road-facilities/wa-barriers.geojson').read_bytes())['features']
        ids=set()
        for f in features:
            p=f['properties']
            self.assertEqual(p['kind'],'dnr_gate')
            self.assertNotIn('accessClass',p)
            self.assertIn(p['RDBARR_STATUS_LBL'],('Closed','Open','Unknown','Seasonal',None))
            lon,lat=f['geometry']['coordinates']
            self.assertTrue(-125<lon<-116 and 45<lat<49.1)
            ids.add(p['source_id'])
        self.assertTrue(ids)
        self.assertEqual(len(ids),len(features))

    def test_snapshot(self):
        for state in ('id','mt','wa'):
            sites=json.loads(Path('public/road-facilities',state+'.geojson').read_bytes())['features']
            expected=set()
            for site in sites:
                p=site['properties']
                self.assertIn(p['kind'],('fs','parking','blm'))
                self.assertEqual(site['geometry']['type'],'Point')
                x,y=site['geometry']['coordinates']
                self.assertTrue(-130<x<-100 and 30<y<51)
                self.assertTrue(p['key'] and p['name'])
                self.assertNotIn('accessClass',p)
                expected.add((p['kind'],p['key']))
            self.assertEqual(len(expected),len(sites))
            self.assertEqual({k for k,_ in expected},{'fs','parking','blm'})
            if state=='wa':
                self.assertTrue(any(s['properties'].get('status')=='UNREACHABLE' for s in sites))


if __name__=='__main__':
    unittest.main()
