import unittest
from review_gap_context import continuous_owner, end_pair, management, road_review, routes, sh


class GapContext(unittest.TestCase):
    def setUp(self):
        self.gap = sh.LineString([(0,0),(100,0)])
        self.left = sh.LineString([(-10,0),(50,0)])
        self.right = sh.LineString([(50,0),(120,0)])

    def test_exact_chain(self):
        matches = list(routes([(self.left,{}),(self.right,{})],self.gap))
        self.assertEqual(len(matches),1)
        self.assertEqual(matches[0][0][0],'straight')
        self.assertEqual(matches[0][2].length,100)

    def test_small_break_and_branch(self):
        self.assertFalse(list(routes([(self.left,{}),(sh.LineString([(50.01,0),(120,0)]),{})],self.gap)))
        self.assertFalse(list(routes([(self.left,{}),(self.right,{}),(sh.LineString([(50,0),(50,10)]),{})],self.gap)))
        result,_ = road_review({'local':[(self.left,{})],'four':[(self.right,{})]},self.gap)
        self.assertEqual(result['roadReview'],'partial')

    def test_bend_is_separate(self):
        bend = sh.LineString([(0,0),(50,30),(100,0)])
        result,_ = road_review({'local':[(bend,{'permanent_identifier':'x'})]},self.gap)
        self.assertEqual(result['roadReview'],'possible')
        self.assertNotIn('checkShape',result)

    def test_separate_ends(self):
        pair=[(sh.LineString([(-50,0),(0,0)]),{'id':1}),(sh.LineString([(100,0),(150,0)]),{'id':2})]
        self.assertTrue(end_pair(pair,self.gap))
        self.assertFalse(end_pair(pair+[(self.left,{'id':3})],self.gap))

    def test_same_owner_different_route_or_missing_measure(self):
        one=dict(RouteID='a',FromMeasure=0,ToMeasure=1,Ownership=64)
        two=dict(one,FromMeasure=1,ToMeasure=2)
        self.assertTrue(continuous_owner([two,one]))
        for other in (dict(two,RouteID='b'),dict(two,FromMeasure=1.001),dict(two,Ownership=1)):
            self.assertFalse(continuous_owner([one,other]))

    def test_land_is_not_a_road(self):
        self.assertEqual(management([[(1,'PVT')]]*3,'MT'),dict(landSamples='PVT|PVT|PVT',allPrivateSamples=True))
        result=management([[],[(3,'BLM')],[(1,'PRIVATE')]],'ID')
        self.assertTrue(result['incompleteSamples'])
        self.assertNotIn('allPrivateSamples',result)
        self.assertNotIn('checkOwner',result)
