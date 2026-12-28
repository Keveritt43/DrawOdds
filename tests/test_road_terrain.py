"""Run from the repository root with the road terrain build dependencies."""
import runpy
import unittest
import numpy as np

terrain = runpy.run_path("scripts/build-road-terrain.py")


class RoadTerrainTest(unittest.TestCase):
    def test_chunk_edges_match_full_grid(self):
        for seed in range(12):
            roads = (np.random.default_rng(seed).random((217, 311)) < seed * .0001).astype("uint8")
            expected = terrain["distance_transform_edt"](
                roads == 0, sampling=terrain["SAMPLE_SPACING"]
            ) if roads.any() else np.full(roads.shape, np.inf)
            actual = terrain["distance_bands"](roads, 1700, 2080, size=46)
            np.testing.assert_array_equal(actual, (expected <= 2080).astype("uint8") + (expected <= 1700))


if __name__ == "__main__":
    unittest.main()
