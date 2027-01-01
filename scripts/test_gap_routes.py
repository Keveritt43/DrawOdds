import unittest
from review_gap_routes import approach, county_text, measure_refs, section, sh, joined


class GapRoutes(unittest.TestCase):
    def setUp(self):
        self.gap = sh.LineString([(0, 0), (100, 0)])

    def test_bend_and_reverse(self):
        bend = sh.LineString([(-10, 0), (0, 0), (50, 14), (100, 0), (120, 0)])
        self.assertEqual(section(bend, self.gap), (0, 103.85, 14))
        self.assertEqual(section(sh.reverse(bend), self.gap), section(bend, self.gap))

    def test_crossing_detour_switchback_and_offset(self):
        for coords in [
            [(50, -50), (50, 50)], [(0, 0), (50, 25), (100, 0)],
            [(0, 0), (52, 4), (49, 8), (100, 0)], [(0, 3.2), (100, 3.2)],
            [(0, 0), (50, 20), (50, -20), (100, 0)],
        ]:
            self.assertIsNone(section(sh.LineString(coords), self.gap))

    def test_adjoining_must_touch(self):
        group = [(sh.LineString(coords), {'RoadName': 'FRONTAGE RD', 'Jurisdict': ' '}, ref)
                 for coords, ref in [([(0, 0), (50, 0)], 'a'), ([(50.01, 0), (100, 0)], 'b')]]
        self.assertIsNone(joined(group, self.gap, 'dnrc'))

    def test_county_scope(self):
        self.assertIsNone(county_text('flathead', {'Class': 'Forest Service Road', 'Designation': 'PUBLIC'}))
        row = dict(status='A', county='MISSOULA', roadclass='Local', access='Unknown', fullroadname='Lane')
        self.assertEqual(county_text('missoula', row), ('Lane', 'unknown'))
        for key, value in [('status', 'X'), ('county', 'GRANITE'), ('roadclass', 'Forest Service')]:
            self.assertIsNone(county_text('missoula', {**row, key: value}))

    def test_approach_must_match_source_and_name(self):
        info = dict(id='101', name='Lane', jurisdiction='FS - FOREST SERVICE', routestatus='EX - EXISTING')
        row = dict(source1='fs_road', label1='LANE')
        self.assertIn('101', approach('mvum', info, row, '1'))
        self.assertIsNone(approach('mvum', info, {**row, 'label1': 'Ridge'}, '1'))
        self.assertIsNone(approach('mvum', info, {**row, 'source1': 'county'}, '1'))

    def test_missing_forest_key_stops_build(self):
        with self.assertRaises(KeyError):
            measure_refs({'routeRefs': 'trail/missing'}, {})
