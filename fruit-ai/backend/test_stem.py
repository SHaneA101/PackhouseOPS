import unittest
from types import SimpleNamespace
from app.stem import partition, training_marks


class StemTests(unittest.TestCase):
    def test_partition(self):
        for bounds in [dict(xyxy=[10,10,20,20]),dict(x_center=.3,y_center=.2,width=.2,height=.1)]:
            items=[dict(class_id=i,**bounds) for i in range(11)]
            visible,context=partition(items)
            self.assertEqual([r["class_id"] for r in visible],[0,9,10])
            self.assertEqual(len(context),8)

    def test_training_preserves_landmark_and_other_views(self):
        marks=[SimpleNamespace(class_id=i,xc=.5,yc=.5,w=0,h=0) for i in [2,8,9,10,2]]
        marks[-1].xc=.6
        out=training_marks(marks,SimpleNamespace(width=100,height=100))
        self.assertEqual([m.class_id for m in out],[8,9,10,2])
        self.assertEqual(len(marks),5)
