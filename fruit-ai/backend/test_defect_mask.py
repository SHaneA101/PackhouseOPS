import unittest
from PIL import Image, ImageDraw
from app.defect_mask import outline, add_detection_edges


class MaskTests(unittest.TestCase):
    def setUp(self):
        self.image = Image.new("RGB", (200, 100), "green")
        self.cells = [{"bounds": [100, 0, 200, 100],
                       "outlines": [[[110, 10], [190, 10], [190, 90], [110, 90]]]}]

    def test_click_is_connected_and_uses_global_coordinates(self):
        draw = ImageDraw.Draw(self.image)
        draw.ellipse((125, 40, 145, 60), fill="black")
        draw.ellipse((155, 40, 175, 60), fill="black")
        ring = outline(self.image, self.cells, [(.675, .5)], 5)
        self.assertGreater(len(ring), 4)
        self.assertTrue(all(125 <= x*200 < 146 for x,y in ring))

    def test_trace_clips_to_fruit(self):
        ring = outline(self.image, self.cells, [(.5,.2),(.7,.2),(.7,.6),(.5,.6)], 5)
        self.assertAlmostEqual(min(x for x,y in ring)*200, 110.5)

    def test_background_and_broad_regions_rejected(self):
        for seed in [(.51, .5), (.75, .5)]:
            with self.assertRaises(ValueError):
                outline(self.image, self.cells, [seed], 5)

    def test_auto_edges_follow_dark_and_light_spots(self):
        for cid,shade in [(1,"white"),(2,"black")]:
            ImageDraw.Draw(self.image).ellipse((125,40,145,60),fill=shade)
            d={"class_id":cid,"xyxy":[120,35,150,65]}
            add_detection_edges(self.image,self.cells,[d])
            self.assertGreater(len(d["edge"]),4)
            self.assertTrue(all(125<=x<146 for x,y in d["edge"]))
            self.assertEqual(d["xyxy"],[120,35,150,65])

    def test_no_edges_on_flat_or_background_or_healthy(self):
        rows=[{"class_id":2,"xyxy":[120,35,150,65]},
              {"class_id":2,"xyxy":[100,0,109,50]},
              {"class_id":0,"xyxy":[120,35,150,65]}]
        add_detection_edges(self.image,self.cells,rows)
        self.assertFalse(any("edge" in r for r in rows))
