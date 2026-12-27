import unittest
from shapely.geometry import LineString
from reconcile_itd_names import classify


class NameTests(unittest.TestCase):
    def test_segment_boundaries(self):
        road=LineString([(0,0),(200,0)])
        east=LineString([(95,0),(200,0)])
        west=LineString([(0,0),(95,0)])
        pieces={'East':east.buffer(3),'West':west.buffer(3)}
        self.assertIsNone(classify(road,pieces))
        self.assertEqual(classify(east,pieces),'East')
        self.assertIsNone(classify(east,dict(pieces,Other=east.buffer(3))))
        self.assertIsNone(classify(LineString([(190,0),(193,0)]),pieces))
