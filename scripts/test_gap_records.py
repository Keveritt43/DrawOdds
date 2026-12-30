import unittest
from collections import defaultdict
from gap_records import covers, add_matches, sh
from annotate_gap_records import road_details


class GapRecordTests(unittest.TestCase):
    def test_reject_crossings_and_detours(self):
        span=sh.LineString([(0,0),(40,0)])
        self.assertTrue(covers(sh.LineString([(80,4),(20,4),(-5,4)]),span))
        self.assertFalse(covers(sh.LineString([(20,-50),(20,50)]),span))
        self.assertFalse(covers(sh.LineString([(0,0),(25,0)]),span))
        self.assertFalse(covers(sh.LineString([(0,0),(20,0),(20,30),(21,0),(40,0)]),span))
        hits=defaultdict(set)
        add_matches(hits,sh.STRtree([span]),sh.MultiLineString([[(0,0),(17,0)],[(22,0),(40,0)]]),'example')
        self.assertFalse(hits)

    def test_lane_match_and_owner_are_independent(self):
        values=[('FacilityType','1','A','2'),('ThroughLanes','2','B','2')]
        self.assertFalse(road_details(values)['roadEvidence'])
        values.append(('ThroughLanes','3','A','2'))
        self.assertIn('two-way',road_details(values)['roadEvidence'])
        self.assertFalse(road_details(values)['roadOwner'])
        values.append(('Ownership','4','A','64'))
        self.assertIn('Forest Service',road_details(values)['roadOwner'])

    def test_missing_montana_owner(self):
        result=road_details([('MSDI','key','Creek Road','','Local','')])
        self.assertFalse(result['roadOwner'])
        self.assertIn('without a recorded owner',result['roadEvidence'])
        self.assertNotIn('accessClass',result)


if __name__=='__main__':
    unittest.main()
