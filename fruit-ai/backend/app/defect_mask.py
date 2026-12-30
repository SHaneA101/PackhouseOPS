"""Create one connected defect outline in normalized full-image coordinates."""
import cv2
import numpy as np


def outline(image, cells, points, tolerance):
    width,height=image.size
    scale=np.array([width,height])
    pixels=np.minimum((np.array(points)*scale+1e-8).astype(np.int32),scale-1)
    x,y=pixels[0]
    cell=next((c for c in cells if c["bounds"][0]<=x<c["bounds"][2]
               and c["bounds"][1]<=y<c["bounds"][3]),None)
    if cells and not cell:
        raise ValueError("Start the mask inside a camera view.")
    l,t,r,b=cell["bounds"] if cell else (0,0,width,height)
    origin=np.array([l,t])
    local=(pixels-origin).astype(np.int32)
    allowed=np.zeros((b-t,r-l),np.uint8)
    if cell and cell.get("outlines"):
        for ring in cell["outlines"]:
            cv2.fillPoly(allowed,[(np.array(ring)-origin).astype(np.int32)],255)
    elif any(c.get("outlines") for c in cells):
        raise ValueError("No fruit found in this view.")
    else:
        allowed.fill(255)

    if len(points)==1:
        sx,sy=map(int,local[0])
        if not allowed[sy,sx]:
            raise ValueError("Click inside the fruit border.")
        rgb=np.asarray(image.crop((l,t,r,b)).convert("RGB"))
        guard=np.pad((allowed==0).astype(np.uint8),1,constant_values=1)
        delta=(tolerance,)*3
        flags=4 | cv2.FLOODFILL_MASK_ONLY | cv2.FLOODFILL_FIXED_RANGE | (255<<8)
        count,*_=cv2.floodFill(rgb.copy(),guard,(sx,sy),None,delta,delta,flags)
        if count>0.3*cv2.countNonZero(allowed):
            raise ValueError("Region too large. Lower tolerance or trace the defect.")
        region=(guard[1:-1,1:-1]==255).astype(np.uint8)
    else:
        region=np.zeros_like(allowed)
        cv2.fillPoly(region,[local],255)
        region &= allowed

    contours,_=cv2.findContours(region,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    parts=[c for c in contours if cv2.contourArea(c)>=1]
    if not parts:
        raise ValueError("Region too small. Increase tolerance or trace a wider outline.")
    if len(parts)>1:
        raise ValueError("Trace one connected defect at a time.")
    # External contours fill holes. Guard the final outline as well as the flood.
    if len(points)==1 and cv2.contourArea(parts[0])>0.3*cv2.countNonZero(allowed):
        raise ValueError("Outline too large. Lower tolerance or trace the defect.")
    contour=cv2.approxPolyDP(parts[0],0.55,True)
    if len(contour)<3 or len(contour)>8192:
        raise ValueError("Trace a simpler outline around the defect.")
    return ((contour[:,0,:]+origin+0.5)/scale).tolist()


def add_detection_edges(image, cells, detections):
    """Estimate visible edges without changing detector scores or grading boxes."""
    if not detections:
        return
    gray=np.asarray(image.convert("L"))
    allowed=np.zeros(gray.shape,np.uint8)
    for cell in cells:
        for ring in cell.get("outlines",[]):
            cv2.fillPoly(allowed,[np.asarray(ring,np.int32)],255)
    restricted=bool(allowed.any())
    for d in detections:
        if d["class_id"] in (0,8):
            continue
        l,t,r,b=d["xyxy"]
        x,y=(l+r)/2,(t+b)/2
        cell=next((c for c in cells if c["bounds"][0]<=x<c["bounds"][2]
                   and c["bounds"][1]<=y<c["bounds"][3]),None)
        if cells and not cell:
            continue
        left,top,right,bottom=cell["bounds"] if cell else (0,0,*image.size)
        l,t=max(left,int(np.floor(l))),max(top,int(np.floor(t)))
        r,b=min(right,int(np.ceil(r))),min(bottom,int(np.ceil(b)))
        if min(r-l,b-t)<5:
            continue
        pad=max(3,round(min(r-l,b-t)*.2))
        x0,y0=max(left,l-pad),max(top,t-pad)
        crop=np.s_[y0:min(bottom,b+pad),x0:min(right,r+pad)]
        pixels=gray[crop]
        valid=allowed[crop]>0 if restricted else np.ones_like(pixels,bool)
        inside=np.s_[t-y0:b-y0,l-x0:r-x0]
        ring=valid.copy()
        ring[inside]=False
        if ring.sum()<8 or valid[inside].mean()<.5:
            continue
        background=np.median(pixels[ring])
        delta=pixels[inside].astype(np.float32)-background
        cid=d["class_id"]
        contrast=delta if cid==1 else -delta if cid==2 else abs(delta)
        contrast=np.clip(contrast,0,255).astype(np.uint8)
        contrast[~valid[inside]]=0
        threshold,_=cv2.threshold(contrast,0,255,cv2.THRESH_OTSU)
        region=(contrast>max(4,threshold)).astype(np.uint8)
        contours,_=cv2.findContours(region,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
        best,score=None,0
        for c in contours:
            area=cv2.contourArea(c)
            if area<max(4,region.size*.012) or area>region.size*.82:
                continue
            x1,y1,w,h=cv2.boundingRect(c)
            dx=(x1+w/2)/region.shape[1]-.5
            dy=(y1+h/2)/region.shape[0]-.5
            rank=area/(1+12*(dx*dx+dy*dy))
            if rank>score:
                best,score=c,rank
        if best is None:
            continue
        poly=cv2.approxPolyDP(best,.6,True)
        if len(poly)<3 or len(poly)>8192 or cv2.contourArea(poly)<4:
            continue
        if restricted:
            filled=np.zeros_like(region)
            cv2.fillPoly(filled,[poly],1)
            if filled[~valid[inside]].any():
                continue
        d["edge"]=(poly[:,0,:]+np.array([l+.5,t+.5])).tolist()
