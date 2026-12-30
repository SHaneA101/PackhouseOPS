"""Synchronized LEFT, CENTER, RIGHT views. Rectangles are half-open pixel bounds."""
import re
from functools import lru_cache
from pathlib import Path

from PIL import Image

CAMERAS = ("LEFT", "CENTER", "RIGHT")
CHANNEL = re.compile(r"\.(RGB|IR|AI|BinaryMask|SOFT2?)(?:_\d+)?$", re.I)


def capture(name):
    stem = Path(name).stem
    match = CHANNEL.search(stem)
    return (stem[:match.start()], match[1].upper()) if match else (stem, "")


def references(rows, root):
    return {(capture(r.original_name)[0], r.width, r.height): root / "images" / r.filename
            for r in rows if capture(r.original_name)[1] == "RGB"}


def layout(row, refs, root):
    key, channel = capture(row.original_name)
    if not channel and not 2.7 <= row.width / row.height <= 5:
        return [], "single"
    path = refs.get((key, row.width, row.height), root / "images" / row.filename)
    return grid(path, path.stat().st_mtime_ns)


@lru_cache(maxsize=512)
def grid(path, modified):
    with Image.open(path) as image:
        return boundaries(image)


def boundaries(image):
    import numpy as np
    width, height = image.size
    if width < 10 or height < 3:
        return [], "single"
    pixels = np.asarray(image.convert("L"))
    # Exported RGB strips have continuous black separators, even for unequal frames.
    blank = np.flatnonzero(pixels.max(axis=0) == 0)
    groups = np.split(blank, np.flatnonzero(np.diff(blank)>1)+1)
    cuts = [int(g[-1]) for g in groups if len(g) and g[0]>width*.02 and g[-1]<width*.98]
    detected = len(cuts)==9 and min(np.diff([0,*cuts,width])) > width*.025
    xs = [0,*cuts,width] if detected else [round(i*width/10) for i in range(11)]
    cells = []
    for i,(left,right) in enumerate(zip(xs,xs[1:])):
        dark = np.flatnonzero(pixels[:,left:right].max(axis=1)==0)
        ys = [0]
        for target in (height/3,2*height/3):
            near = dark[abs(dark-target)<height*.07]
            ys.append(int(near[abs(near-target).argmin()]) if len(near) else round(target))
        ys.append(height)
        for camera,top,bottom in zip(CAMERAS,ys,ys[1:]):
            cells.append(dict(camera=camera,position=i+1,bounds=[left,top,right,bottom]))
    return cells, "detected" if detected else "estimated"


def split_captures(rows, fraction):
    keys = list(dict.fromkeys(capture(r.original_name)[0] for r in rows))
    if len(keys)<2:
        raise ValueError("Training and validation need separate fruit captures.")
    return set(keys[-max(1,int(len(keys)*fraction)):])


def export_views(row, cells, boxes, source, out, split, dot_px=16):
    # Preserve source annotations. Assign a crossing box only to its centre view
    # and clip it at that view's edges. Never label a visible fragment as background.
    from PIL import ImageStat
    written = 0
    with Image.open(source) as im:
        for cell in cells:
            l,t,r,b = cell["bounds"]
            labels = []
            fragment = False
            for box in boxes:
                x,y = box.xc*row.width, box.yc*row.height
                if box.w==box.h==0:
                    # Keep a dot on a divider in exactly one synchronized view.
                    x=min(x,row.width-1e-7)
                    y=min(y,row.height-1e-7)
                    if not (l<=x<r and t<=y<b):
                        continue
                    dx=dy=dot_px/2
                else:
                    dx,dy = box.w*row.width/2, box.h*row.height/2
                x1,x2 = max(x-dx,l), min(x+dx,r)
                y1,y2 = max(y-dy,t), min(y+dy,b)
                if x2<=x1 or y2<=y1:
                    continue
                if not (l<=x<r and t<=y<b):
                    fragment = True
                    continue
                coords = ((x1+x2-2*l)/(2*(r-l)), (y1+y2-2*t)/(2*(b-t)),
                          (x2-x1)/(r-l), (y2-y1)/(b-t))
                labels.append(str(box.class_id)+" "+" ".join(f"{v:.7f}" for v in coords))
            crop = im.crop(cell["bounds"]).convert("RGB")
            if not labels and (fragment or max(ImageStat.Stat(crop).extrema)[1]==0):
                continue
            stem = f"{row.id}_{cell['camera']}_{cell['position']:02d}"
            crop.save(out/"images"/split/(stem+".png"))
            (out/"labels"/split/(stem+".txt")).write_text("\n".join(labels))
            written += 1
    return written

def fruit_outlines(row, rows, root, cells):
    """Match the binary channel of this capture, including duplicate export suffix."""
    stem = Path(row.original_name).stem
    match = CHANNEL.search(stem)
    if not match or not cells:
        return cells
    mask_name = (stem[:match.start(1)]+"BinaryMask"+stem[match.end(1):]).casefold()
    mask = next((r for r in rows if Path(r.original_name).stem.casefold()==mask_name
                 and (r.width,r.height,r.fruit)==(row.width,row.height,row.fruit)),None)
    if mask is None:
        return cells
    path = root/"images"/mask.filename
    if not path.is_file():
        return cells
    bounds = tuple(tuple(c["bounds"]) for c in cells)
    try:
        shapes = trace_mask(path,path.stat().st_mtime_ns,bounds)
    except OSError:
        return cells
    return [dict(cell,**shape) for cell,shape in zip(cells,shapes)]


@lru_cache(maxsize=128)
def trace_mask(path, modified, bounds):
    import cv2
    import numpy as np
    with Image.open(path) as source:
        mask = np.asarray(source.convert("L"))
    shapes = []
    for l,t,r,b in bounds:
        crop = (mask[t:b,l:r] > 127).astype(np.uint8)
        contours,_ = cv2.findContours(crop,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
        # Suppress sensor specks and avoid measuring a merged or clipped silhouette.
        significant = [c for c in contours if cv2.contourArea(c) > crop.size*.04]
        outlines = []
        for c in significant:
            points = cv2.approxPolyDP(c,0.75,True).reshape(-1,2)
            outlines.append([[int(x)+l+.5,int(y)+t+.5] for x,y in points])
        width = None
        if len(significant)==1:
            x,y,w,h = cv2.boundingRect(significant[0])
            if x>0 and y>0 and x+w<r-l and y+h<b-t and .65<w/h<1.5:
                width = w
        shapes.append({"outlines":outlines,"width_px":width})
    return shapes
