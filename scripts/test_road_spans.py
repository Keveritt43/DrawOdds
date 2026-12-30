import unittest
from idaho_gap_ends import joined_owner,sh
from review_private_spans import eligible
from review_road_spans import details
from blm_rule_overlay import id_ohv


class SpanTests(unittest.TestCase):
    def test_both_private_fields_required(self):
        r=dict(Source='USFS MVUM Plus',Status='EX - EXISTING',System='P - PRIVATE',
               Jurisdict='P - PRIVATE',OpenForUseTo=None,GlobalID='a')
        self.assertTrue(eligible(r))
        for field,value in [('System','NFSR - NATIONAL FOREST SYSTEM ROAD'),
                            ('Jurisdict','FS - FOREST SERVICE'),('OpenForUseTo','PUBLIC'),
                            ('Status','DE - DECOMMISSIONED')]:
            self.assertFalse(eligible(dict(r,**{field:value})))
        note=details([('dnrc',r)],[],{'a':'access review'})
        self.assertIn('withheld',note['spanDetails'])
        self.assertTrue(note['privateSpan'])
        self.assertNotIn('roadOwner',note)
        self.assertNotIn('accessClass',note)

    def test_exact_ownership_continuity(self):
        span=sh.LineString([(0,0),(100,0)])
        def piece(x1,x2,owner=25,route='R',start=0):
            return sh.LineString([(x1,0),(x2,0)]),dict(FromMeasure=start,ToMeasure=start+1,
                RouteID=route,Ownership=owner,OBJECTID=start)
        first=piece(0,50)
        self.assertEqual(joined_owner([first,piece(50,100,start=1)],span),('R',25,['0','1']))
        for second in [piece(51,100,start=1),piece(50,100,start=2),piece(50,100,2,start=1),
                       piece(50,100,route='S',start=1)]:
            self.assertIsNone(joined_owner([first,second],span))

    def test_no_match_and_authority(self):
        self.assertFalse(details([],[],{}))
        r=dict(PLAN_OHV_ROUTE_DSGNTN='Closed',PLAN_ROUTE_DSGNTN_AUTH='BLM',
               DSTRBTE_EXTRNL_CODE='YES',ADMIN_ST='ID')
        self.assertTrue(id_ohv(r))
        for field,value in [('PLAN_ROUTE_DSGNTN_AUTH','NON-BLM'),('ADMIN_ST','MT'),
                            ('DSTRBTE_EXTRNL_CODE','NO'),('PLAN_OHV_ROUTE_DSGNTN','UNKNOWN')]:
            self.assertFalse(id_ohv(dict(r,**{field:value})))

    def test_restriction_does_not_confer_ownership(self):
        r=dict(PLAN_OHV_ROUTE_DSGNTN='CLOSED',PLAN_ROUTE_DSGNTN_AUTH='UNKNOWN')
        status=details([('blm',r)],[],{})
        self.assertTrue(status['limitedSpan'])
        self.assertNotIn('privateSpan',status)
        self.assertIn('outside BLM or unknown',status['spanDetails'])


if __name__=='__main__':
    unittest.main()
