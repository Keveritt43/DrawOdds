import unittest
from blm_rule_overlay import rule
from blm_route_rules import select


class RoadRules(unittest.TestCase):
    def setUp(self):
        self.record=dict(ADMIN_ST='ID',PLAN_ROUTE_DSGNTN_AUTH='BLM',PLAN_ACCESS_RSTRCT='NONE',
                         PLAN_SEASON_RSTRCT_CODE='YES',PLAN_ADD_MODE_TRNSPRT_RSTRT_CD='NO',
                         PLAN_ALLOW_MODE_TRNSPRT='ALL_MOTO_VEH',OHV_DSGNTN_LIM_EXPLAIN='Open May 1 to December 15')

    def test_state_and_authority(self):
        self.assertTrue(select(self.record,'ID'))
        self.assertFalse(select(self.record,'MT'))
        self.assertFalse(select(dict(self.record,PLAN_ROUTE_DSGNTN_AUTH='UNKNOWN'),'ID'))

    def test_ambiguous_dates_and_vehicles(self):
        self.assertEqual(rule(self.record)['dates'],'05/01-12/15')
        for field,value in [('PLAN_ACCESS_RSTRCT','UNKNOWN'),('PLAN_SEASON_RSTRCT_CODE','NO'),
                            ('PLAN_ALLOW_MODE_TRNSPRT','UNK'),('PLAN_ADD_MODE_TRNSPRT_RSTRT_CD','YES'),
                            ('OHV_DSGNTN_LIM_EXPLAIN','Open May 1 to December 15 except on weekends'),
                            ('OHV_DSGNTN_LIM_EXPLAIN','Open 2/31 to 5/1'),
                            ('OHV_DSGNTN_LIM_EXPLAIN','Limited seasonally by')]:
            result=rule(dict(self.record,**{field:value}))
            self.assertEqual((result['action'],result['dates']),('check',''))
            self.assertTrue(result['note'])

    def test_restrictions_override_dates(self):
        for access,action in [('Admin Only','admin'),('Authorized/Permitted User Only','permit')]:
            result=rule(dict(self.record,PLAN_ACCESS_RSTRCT=access))
            self.assertEqual((result['action'],result['dates']),(action,''))
        p=dict(self.record,OHV_DSGNTN_LIM_EXPLAIN='Closed March 25 - May 15 5:00AM - 9:00AM')
        self.assertEqual(rule(p)['action'],'hours')


if __name__=='__main__':
    unittest.main()
