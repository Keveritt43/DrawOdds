"""Offline checks for Idaho and Montana road additions."""
import unittest

from north_road_review import continuous_match, itd_match, metric, route_matches, shape, mapping, sh, significant, index_lines


class NorthRoadReview(unittest.TestCase):
    def setUp(self):
        self.geo=sh.LineString([(-116,46),(-115.998,46)])
        self.line=metric([self.geo])[0]
        self.props=dict(ROUTE_ID='A1',OWNERSHIP=4,F_SYSTEM=5,FACILITY_TYPE=2)
        self.layers=[{'A1':[(code,1,mapping(self.geo))]} for code in (25,5,2)]

    def test_continuous_route(self):
        self.assertTrue(route_matches(self.line,[self.line]))
        a,b=self.line.coords
        detour=sh.LineString([a,(a[0],a[1]+80),b])
        self.assertFalse(route_matches(self.line,[detour]))
        self.assertFalse(route_matches(self.line,[]))

    def test_connected_mdt_sections(self):
        line=sh.LineString([(0,0),(160,0)])
        first=sh.LineString([(0,0),(80,0)])
        second=sh.LineString([(160,0),(80,0)])
        self.assertTrue(continuous_match(line,[first,second]))
        self.assertFalse(continuous_match(line,[first,sh.LineString([(81,0),(160,0)])]))
        self.assertFalse(continuous_match(line,[first,second,sh.LineString([(80,0),(80,90)])]))

    def test_itd_evidence(self):
        self.assertTrue(itd_match(self.line,self.props,self.layers))
        for change in (dict(ROUTE_ID='B2'),dict(F_SYSTEM=4),dict(F_SYSTEM=6),dict(FACILITY_TYPE=1)):
            self.assertFalse(itd_match(self.line,self.props|change,self.layers))
        for i in range(3):
            layers=self.layers.copy()
            layers[i]={}
            self.assertFalse(itd_match(self.line,self.props,layers))
        self.layers[0]['A1'][0]=(2,1,mapping(self.geo))
        self.assertFalse(itd_match(self.line,self.props,self.layers))

    def test_overlap(self):
        self.assertTrue(significant([self.line],index_lines([self.line]))[0])
        self.assertFalse(significant([self.line],index_lines([self.line.offset_curve(50)]))[0])


if __name__=='__main__':
    unittest.main()
