import unittest
from build_community_roads import tile_keys
from extract_community_roads import restriction


class CommunityRoads(unittest.TestCase):
    def test_specific_mode_overrides_general_access(self):
        self.assertIsNone(restriction(dict(access='private', motor_vehicle='yes')))
        self.assertIsNone(restriction(dict(vehicle='no', motorcar='permissive')))
        self.assertEqual(restriction(dict(access='yes', motor_vehicle='no')), 'no')
        self.assertEqual(restriction(dict(access='permissive', vehicle='private')), 'private')
        self.assertEqual(restriction({'access': 'no', 'motorcar:conditional': 'yes @ (Mo)'}), 'conditional')

    def test_gate_and_lock_are_not_access_rules(self):
        for tags in ({}, {'locked': 'yes'}, {'barrier': 'gate'}, {'access': 'unknown'}):
            self.assertIsNone(restriction(tags))

    def test_western_longitudes_and_boundary(self):
        self.assertEqual(list(tile_keys((-115.01, 44.21, -115, 44.52))),
                         ['-231_88', '-231_89', '-230_88', '-230_89'])
