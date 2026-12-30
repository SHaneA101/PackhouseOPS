"""Class 8 remains a learnable landmark for existing and new detectors."""
STEM = 8
ALLOWED = {0, 9, 10}  # healthy, bruising, soft spots


def _keep(class_id, x, y, regions):
    return class_id in ALLOWED or not any(
        l <= x <= r and t <= y <= b for l, t, r, b in regions
    )


def training_marks(marks, image):
    regions = []
    for m in marks:
        if m.class_id == STEM:
            dx, dy = m.w / 2 or 8 / image.width, m.h / 2 or 8 / image.height
            regions.append((m.xc-dx, m.yc-dy, m.xc+dx, m.yc+dy))
    return [m for m in marks if m.class_id == STEM or _keep(m.class_id, m.xc, m.yc, regions)]


def partition(items):
    """Separate context so clients can recalculate at another confidence cutoff."""
    def bounds(item):
        if "xyxy" in item:
            return item["xyxy"]
        x, y = item["x_center"], item["y_center"]
        dx, dy = item["width"]/2, item["height"]/2
        return (x-dx, y-dy, x+dx, y+dy)

    regions = [bounds(d) for d in items if d["class_id"] == STEM]
    evidence, context = [], []
    for item in items:
        l,t,r,b = bounds(item)
        cid = item["class_id"]
        if cid == STEM or not _keep(cid, (l+r)/2, (t+b)/2, regions):
            context.append(item)
        else:
            evidence.append(item)
    return evidence, context
