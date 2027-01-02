import unittest
from shapely.geometry import LineString

from mt_a620_roads import eligible, mdt_road, supports, refuge


class RouteMatch(unittest.TestCase):
    def test_no_missing_lane_shortcut(self):
        row = dict(STATE_ID=30, DATA_YEAR=2024, ROUTE_ID='A', OWNERSHIP=2, F_SYSTEM=7,
                   FACILITY_TYPE=2, IS_RESTRICTED=None, THROUGH_LANES=None)
        self.assertTrue(eligible(row))
        for key,value in [('ROUTE_ID',None),('STATE_ID',16),('IS_RESTRICTED',1),('FACILITY_TYPE',3),
                          ('OWNERSHIP',26),('OWNERSHIP',63),('THROUGH_LANES',0)]:
            self.assertFalse(eligible({**row,key:value}))
        state = dict(ROUTE_ID='A',SYSTEM='Off System',ROUTE_CATG='Road',THRU_LANES=2)
        self.assertTrue(mdt_road(state))
        for key,value in [('SEASONAL','Y'),('ROUTE_CATG','Alley'),('THRU_LANES',0),('THRU_LANES',None)]:
            self.assertFalse(mdt_road({**state,key:value}))

    def test_full_span_with_no_gap_or_false_crossing(self):
        line = LineString([(0,0),(200,0)])
        start = LineString([(0,0),(100,0)])
        self.assertEqual(supports(line,[(start,2),(LineString([(100.002,0),(200,0)]),3)]),'2,3')
        self.assertFalse(supports(line,[(start,2),(LineString([(101,0),(200,0)]),3)]))
        self.assertFalse(supports(line,[(LineString([(0,0),(100,15),(200,0)]),4)]))
        self.assertFalse(supports(line,[(LineString([(100,-5),(100,8)]),5)]))

    def test_refuge_requires_more_than_public_inventory_flag(self):
        p = dict(USER_ACCESS='Public',TYPEROUTE='Road',ROUTE_STATUS='Existing',STATE1='MT',
                 PUBLICDISPLAY='Yes',SEASONAL='Unknown',ORGNAME='Bowdoin National Wildlife Refuge',
                 NAT_RTE_ID='FWS-61580-011AZ')
        self.assertEqual(refuge(None,p,{}),'verified')
        self.assertEqual(refuge(None,{**p,'USER_ACCESS':'Administrative'},{}),'not eligible')
        self.assertEqual(refuge(None,{**p,'NAT_RTE_ID':'FWS-61580-010'},{}),'off tour')
        p.update(ORGNAME='Charles M. Russell National Wildlife Refuge',ROUTE_NAME='Route 101 Rd')
        self.assertEqual(refuge(None,p,{}),'bridge')
