import unittest
from idaho_private_crossings import crossing, WARNINGS
from review_gap_access import extent, line_match, polygon_note, sh


class AccessReview(unittest.TestCase):
    def setUp(self):
        self.line = sh.LineString([(0, 0), (100, 0)])

    def test_private_notice_requires_both_fields(self):
        row = dict(JURISDICTION='Private', Narrative=next(iter(WARNINGS)))
        self.assertTrue(crossing(row))
        self.assertFalse(crossing({**row, 'JURISDICTION': 'BLM'}))
        for note in [None, 'Private land nearby', 'Public right of access by easement']:
            self.assertFalse(crossing({**row, 'Narrative': note}))

    def test_road_right_requires_road_type_and_no_expiration(self):
        row = dict(righttype='Road Right-Of-Way', localcaseid='TEST', expirationdate=None)
        self.assertIn('Case TEST', polygon_note('fsright', row, 'full'))
        for kind in ['Trail Right-Of-Way', 'Railroad Right-Of-Way', None]:
            self.assertIsNone(polygon_note('fsright', {**row, 'righttype':kind}, 'full'))
        self.assertIsNone(polygon_note('fsright', {**row, 'expirationdate':1}, 'partial'))

    def test_partial_coverage_and_tangencies(self):
        self.assertEqual(extent(sh.box(-2,-1,101,1), self.line), 'full')
        self.assertEqual(extent(sh.box(-2,-1,99.9,1), self.line), 'partial')
        for polygon in [sh.box(-1,0,101,5), sh.box(-1,-2,18,2), sh.box(2,1,100,3)]:
            self.assertIsNone(extent(polygon, self.line))

    def test_single_line_required(self):
        self.assertEqual(line_match(self.line, self.line), 'straight')
        self.assertEqual(line_match(sh.LineString([(0,0),(50,15),(100,0)]), self.line), 'bend')
        self.assertIsNone(line_match(sh.MultiLineString([[(0,0),(45,0)],[(45,0),(100,0)]]), self.line))
        self.assertIsNone(line_match(sh.LineString([(50,-100),(50,100)]), self.line))
