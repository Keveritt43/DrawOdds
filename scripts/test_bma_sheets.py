import unittest
from bma_sheets import sheets, attach


class PropertyMaps(unittest.TestCase):
    def test_matching(self):
        base=dict(kind='bma_area',REGION=6,BMANUM=66,BMANAME='Swenson',PTYPE=1)
        north=dict(base,PDFMAP='north')
        south=dict(base,PTYPE=2,PDFMAP='south')
        point=dict(base,kind='bma_point',PDFMAP='south')
        attach(point,sheets([north,south]))
        self.assertEqual(point['PDFMAP'],'north')
        attach(point,sheets([south,north,dict(north,PDFMAP='other')]))
        self.assertNotIn('PDFMAP',point)
        route=dict(point,kind='bma_route',PDFMAP='agency')
        attach(route,sheets([north]))
        self.assertEqual(route['PDFMAP'],'agency')
