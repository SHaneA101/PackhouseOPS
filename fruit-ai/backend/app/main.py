from functools import lru_cache
from typing import Literal, Annotated
from pydantic import model_validator
from types import SimpleNamespace
from . import views, stem
from .learning import learning_routes
from .web_source import public_url
from fastapi import Form
from .defect_mask import add_detection_edges
import os, uuid, json, shutil, threading
from pathlib import Path
from io import BytesIO
from PIL import Image
from fastapi import FastAPI, UploadFile, File, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, String, Integer, Float, Boolean, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker, Session

DATA = Path(os.getenv("DATA_DIR", "./data")).resolve()
for name in ["images","previews","labels","datasets","runs","models"]: (DATA/name).mkdir(parents=True,exist_ok=True)
URL = os.getenv("DATABASE_URL", f"sqlite:///{(DATA/'fruit_ai.db').as_posix()}")
engine = create_engine(URL, connect_args={"check_same_thread":False} if URL.startswith("sqlite") else {}, pool_pre_ping=True)
SessionLocal = sessionmaker(engine, autoflush=False, expire_on_commit=False)
class Base(DeclarativeBase): pass
class ImageRow(Base):
    __tablename__="images"
    id:Mapped[int]=mapped_column(Integer,primary_key=True)
    filename:Mapped[str]=mapped_column(String(255),unique=True)
    original_name:Mapped[str]=mapped_column(String(255))
    fruit:Mapped[str]=mapped_column(String(30),default="plum")
    width:Mapped[int]=mapped_column(Integer)
    height:Mapped[int]=mapped_column(Integer)
    reviewed:Mapped[bool]=mapped_column(Boolean,default=False)
class WebPhoto(Base):
    __tablename__="website_photos"
    image_id:Mapped[int]=mapped_column(Integer,primary_key=True)
    source:Mapped[str]=mapped_column(Text)
    photo:Mapped[str]=mapped_column(Text)
class BoxRow(Base):
    __tablename__="boxes"
    id:Mapped[int]=mapped_column(Integer,primary_key=True)
    image_id:Mapped[int]=mapped_column(Integer,index=True)
    class_id:Mapped[int]=mapped_column(Integer)
    xc:Mapped[float]=mapped_column(Float); yc:Mapped[float]=mapped_column(Float)
    w:Mapped[float]=mapped_column(Float); h:Mapped[float]=mapped_column(Float)
class MaskRow(Base):
    __tablename__="defect_masks"
    box_id:Mapped[int]=mapped_column(Integer,primary_key=True)
    points:Mapped[str]=mapped_column(Text)

class JobRow(Base):
    __tablename__="jobs"
    id:Mapped[int]=mapped_column(Integer,primary_key=True)
    status:Mapped[str]=mapped_column(String(30),default="queued")
    message:Mapped[str]=mapped_column(Text,default="")
    epochs:Mapped[int]=mapped_column(Integer,default=50)
    size:Mapped[str]=mapped_column(String(10),default="n")
    fruit:Mapped[str]=mapped_column(String(30),default="plum")
    metrics:Mapped[str]=mapped_column(Text,default="{}")
class ModelRow(Base):
    __tablename__="models"
    id:Mapped[int]=mapped_column(Integer,primary_key=True)
    version:Mapped[str]=mapped_column(String(50))
    path:Mapped[str]=mapped_column(String(500))
    promoted:Mapped[bool]=mapped_column(Boolean,default=False)
    metrics:Mapped[str]=mapped_column(Text,default="{}")
Base.metadata.create_all(engine)
CLASSES=["healthy","light_defect","dark_defect","rot","crack_split","scar_skin_damage","insect_damage","sunburn","stem_area","bruising","soft_spots","doubles"]
app=FastAPI(title="PACK OS AI Fruit Intelligence",version="0.1.0")
app.include_router(learning_routes(DATA))
app.add_middleware(CORSMiddleware,allow_origins=os.getenv("CORS_ORIGINS","http://localhost:5174").split(","),allow_methods=["*"],allow_headers=["*"])
for folder in ("images", "previews", "batches"):
    app.mount("/files/" + folder, StaticFiles(directory=str(DATA / folder), check_dir=False), name=folder)
def dbdep():
    db=SessionLocal()
    try: yield db
    finally: db.close()
def imgout(x):
    return {"capture":views.capture(x.original_name)[0],"channel":views.capture(x.original_name)[1],"id":x.id,"filename":x.filename,"original_name":x.original_name,"fruit":x.fruit,"width":x.width,"height":x.height,"reviewed":x.reviewed,"url":f"/files/images/{x.filename}"}
class Location(BaseModel):
    class_id:int=Field(ge=0,lt=len(CLASSES))
    x_center:float=Field(ge=0,le=1); y_center:float=Field(ge=0,le=1)
class Box(Location):
    kind:Literal["box"]="box"
    width:float=Field(gt=0,le=1); height:float=Field(gt=0,le=1)
class Dot(Location):
    kind:Literal["dot"]
    width:Literal[0]=0
    height:Literal[0]=0
Coordinate = Annotated[float, Field(ge=0,le=1)]
Point = tuple[Coordinate,Coordinate]

class Mask(Location):
    kind:Literal["mask"]
    outline:list[Point]=Field(min_length=3,max_length=8192)
    width:float
    height:float

    @model_validator(mode="after")
    def derive_bounds(self):
        xs,ys=zip(*self.outline)
        area=sum(x*ys[i-1]-y*xs[i-1] for i,(x,y) in enumerate(self.outline))
        if abs(area)<1e-14:
            raise ValueError("Trace a region with an interior.")
        self.x_center=(min(xs)+max(xs))/2
        self.y_center=(min(ys)+max(ys))/2
        self.width=max(xs)-min(xs)
        self.height=max(ys)-min(ys)
        return self

class MaskRequest(BaseModel):
    points:list[Point]=Field(min_length=1,max_length=8192)
    tolerance:int=Field(default=5,ge=1,le=60)

class Boxes(BaseModel): annotations:list[Box|Dot|Mask]

# Positive dimensions have always been required for boxes. Zero on both
# axes reserves a true point without changing the existing database schema.
DEFAULT_DOT_PX=16

def detector_label(b,row,side=DEFAULT_DOT_PX):
    if b.w or b.h:
        return b
    def axis(center,length):
        radius=side/(2*length)
        lo,hi=max(0,center-radius),min(1,center+radius)
        return (lo+hi)/2,hi-lo
    x,w=axis(b.xc,row.width)
    y,h=axis(b.yc,row.height)
    return SimpleNamespace(class_id=b.class_id,xc=x,yc=y,w=w,h=h)

def yolo_labels(boxes):
    return "".join(f"{b.class_id} {b.xc:.7f} {b.yc:.7f} {b.w:.7f} {b.h:.7f}\n" for b in boxes)

class Train(BaseModel):
    scratch:bool=True
    dot_px:int=Field(DEFAULT_DOT_PX,ge=2,le=256)
    frames:bool=False
    fruit:str="plum"; model_size:str="n"; epochs:int=Field(50,ge=1,le=500)
    val_fraction:float=Field(.2,gt=.05,lt=.5)

@app.get("/api/health")
def health(): return {"status":"ok","service":"PACK OS AI Fruit Intelligence"}
@app.get("/api/classes")
def classes(): return [{"id":i,"name":n} for i,n in enumerate(CLASSES)]
@app.get("/api/images")
def images(fruit:str="plum",db:Session=Depends(dbdep)):
    rows=db.query(ImageRow,WebPhoto).outerjoin(WebPhoto,ImageRow.id==WebPhoto.image_id).filter(ImageRow.fruit==fruit).order_by(ImageRow.id.desc())
    return [{**imgout(row),**({"source":source.source,"photo":source.photo} if source else {})} for row,source in rows]
@app.post("/api/images")
async def upload(file:UploadFile=File(...),fruit:str="plum",db:Session=Depends(dbdep),
                 source:str=Form(""),photo:str=Form("")):
    if source or photo:
        source,photo=public_url(source),public_url(photo)
        if db.query(WebPhoto).join(ImageRow,ImageRow.id==WebPhoto.image_id).filter(WebPhoto.photo==photo,ImageRow.fruit==fruit).first():
            raise HTTPException(409,"This website photo is already in the selected dataset.")
    if fruit not in ["plum","citrus"]: raise HTTPException(400,"Fruit must be plum or citrus.")
    ext=Path(file.filename or "").suffix.lower()
    tiff=ext in {".tif",".tiff"}
    if not tiff and ext not in {".jpg",".jpeg",".png",".webp"}:
        raise HTTPException(400,"Use TIFF (.tif or .tiff), JPEG, PNG or WebP.")
    raw=await file.read(20*1024*1024+1)
    if len(raw)>20*1024*1024: raise HTTPException(413,"Image limit is 20 MB.")
    preview=None
    try:
        with Image.open(BytesIO(raw)) as im:
            if (im.format=="TIFF") != tiff:
                raise HTTPException(400,"The file contents do not match the TIFF extension.")
            w,h=im.size
            if tiff:
                if w*h>40_000_000:
                    raise HTTPException(413,"TIFF images must be 40 megapixels or smaller.")
                if getattr(im,"is_animated",False):
                    raise HTTPException(400,"Upload each TIFF page as a separate capture.")
                im.load()
                w,h=im.size
                preview=BytesIO()
                im.convert("RGB").save(preview,format="JPEG",quality=95,subsampling=0)
            else:
                im.verify()
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(400,"Invalid or unreadable image file.") from error

    name=uuid.uuid4().hex+ext
    original=DATA/"images"/name
    thumbnail=DATA/"previews"/(original.stem+".jpg")
    row=ImageRow(filename=name,original_name=file.filename or name,fruit=fruit,width=w,height=h)
    try:
        original.write_bytes(raw)
        if preview is not None:
            thumbnail.write_bytes(preview.getvalue())
        db.add(row)
        if source:
            db.flush()
            db.add(WebPhoto(image_id=row.id,source=source,photo=photo))
        db.commit()
    except Exception:
        db.rollback()
        original.unlink(missing_ok=True)
        if preview is not None:
            thumbnail.unlink(missing_ok=True)
        raise
    db.refresh(row)
    return imgout(row)

def image_layout(row, db):
    rows=db.query(ImageRow).filter_by(fruit=row.fruit,width=row.width,height=row.height).all()
    return views.layout(row,views.references(rows,DATA),DATA)


@app.get("/api/images/{iid}/views")
def camera_views(iid:int,db:Session=Depends(dbdep)):
    row=db.get(ImageRow,iid)
    if not row: raise HTTPException(404,"Image not found")
    rows=db.query(ImageRow).filter_by(fruit=row.fruit,width=row.width,height=row.height).all()
    cells,method=views.layout(row,views.references(rows,DATA),DATA)
    return {"views":views.fruit_outlines(row,rows,DATA,cells),"method":method}


@app.get("/api/images/{iid}/annotations")
def get_boxes(iid:int,db:Session=Depends(dbdep)):
    if not db.get(ImageRow,iid): raise HTTPException(404,"Image not found")
    marks=db.query(BoxRow,MaskRow).outerjoin(MaskRow,MaskRow.box_id==BoxRow.id).filter(
        BoxRow.image_id==iid).order_by(BoxRow.id)
    return [{"kind":"mask" if mask else "dot" if b.w==b.h==0 else "box",
             "class_id":b.class_id,"x_center":b.xc,"y_center":b.yc,"width":b.w,"height":b.h,
             **({"outline":json.loads(mask.points)} if mask else {})} for b,mask in marks]

@app.post("/api/images/{iid}/defect-mask")
def preview_mask(iid:int,p:MaskRequest,db:Session=Depends(dbdep)):
    from .defect_mask import outline
    cells=camera_views(iid,db)["views"]
    row=db.get(ImageRow,iid)
    try:
        with Image.open(DATA/"images"/row.filename) as image:
            return {"outline":outline(image,cells,p.points,p.tolerance)}
    except ValueError as error:
        raise HTTPException(422,str(error)) from error

@app.put("/api/images/{iid}/annotations")
def put_boxes(iid:int,p:Boxes,db:Session=Depends(dbdep)):
    row=db.get(ImageRow,iid)
    if not row: raise HTTPException(404,"Image not found")
    row.reviewed=False
    previous=db.query(BoxRow.id).filter_by(image_id=iid)
    db.query(MaskRow).filter(MaskRow.box_id.in_(previous)).delete(synchronize_session=False)
    db.query(BoxRow).filter_by(image_id=iid).delete()
    marks=[BoxRow(image_id=iid,class_id=b.class_id,xc=b.x_center,yc=b.y_center,w=b.width,h=b.height) for b in p.annotations]
    db.add_all(marks)
    db.flush()
    for mark,annotation in zip(marks,p.annotations):
        if isinstance(annotation,Mask):
            db.add(MaskRow(box_id=mark.id,points=json.dumps(annotation.outline)))
    db.commit()
    (DATA/"labels"/(Path(row.filename).stem+".txt")).write_text(yolo_labels(detector_label(b,row) for b in stem.training_marks(marks,row)))
    return {"saved":len(p.annotations)}
@app.post("/api/images/{iid}/review")
def review(iid:int,db:Session=Depends(dbdep)):
    row=db.get(ImageRow,iid)
    if not row: raise HTTPException(404,"Image not found")
    row.reviewed=True;db.commit();return {"reviewed":True}
def training_worker(job_id:int,fruit:str,size:str,epochs:int,val_fraction:float,frames:bool=False,dot_px:int=DEFAULT_DOT_PX,scratch:bool=True,imgsz:int=640):
    db=SessionLocal(); job=db.get(JobRow,job_id)
    try:
        job.status="running";job.message="Preparing reviewed dataset";db.commit()
        rows=db.query(ImageRow).filter_by(fruit=fruit,reviewed=True).order_by(ImageRow.id).all()
        if len(rows)<10: raise ValueError("At least 10 reviewed images are required.")
        out=DATA/"datasets"/f"{fruit}_job_{job_id}"
        if out.exists(): shutil.rmtree(out)
        for split in ["train","val"]:
            (out/"images"/split).mkdir(parents=True);(out/"labels"/split).mkdir(parents=True)
        valids=views.split_captures(rows,val_fraction)
        refs=views.references(db.query(ImageRow).filter_by(fruit=fruit).all(),DATA) if frames else {}
        totals={"train":0,"val":0}
        for row in rows:
            split="val" if views.capture(row.original_name)[0] in valids else "train"
            boxes=db.query(BoxRow).filter_by(image_id=row.id).all()
            boxes=stem.training_marks(boxes,row)
            if frames:
                cells,method=views.layout(row,refs,DATA)
                if method!="detected":
                    raise ValueError(f"Cannot verify camera dividers for {row.original_name}. Use full images.")
                totals[split]+=views.export_views(row,cells,boxes,DATA/"images"/row.filename,out,split,dot_px)
                continue
            shutil.copy2(DATA/"images"/row.filename,out/"images"/split/row.filename)
            (out/"labels"/split/(Path(row.filename).stem+".txt")).write_text(
                yolo_labels(detector_label(b,row,dot_px) for b in boxes))
        if frames and not all(totals.values()):
            raise ValueError("Both splits need usable camera views.")
        names="\n".join(f"  {i}: {v}" for i,v in enumerate(CLASSES))
        yaml=out/"data.yaml";yaml.write_text(f"path: {out.as_posix()}\ntrain: images/train\nval: images/val\nnames:\n{names}\n")
        from ultralytics import YOLO
        job.message="Training YOLO model";db.commit()
        model=YOLO(f"yolov8{size}.yaml" if scratch else str(DATA/f"yolov8{size}.pt"))
        def progress(trainer):
            job.message=f"{'From scratch' if scratch else 'Fine tuning'} - epoch {trainer.epoch+1}/{epochs}"
            db.commit()
        model.add_callback("on_train_epoch_start",progress)
        result=model.train(data=str(yaml),epochs=epochs,imgsz=imgsz,pretrained=not scratch,workers=0,amp=False,plots=False,project=str(DATA/"runs"/fruit),name=f"job_{job_id}",exist_ok=True)
        best=Path(result.save_dir)/"weights"/"best.pt"
        if not best.exists(): raise RuntimeError("Training finished without best.pt")
        target=DATA/"models"/f"{fruit}_job_{job_id}_best.pt";shutil.copy2(best,target)
        metrics=json.dumps({"dot_px":dot_px, "frames":frames, "views":totals if frames else None,
            "scratch":scratch, "images":len(rows), "imgsz":imgsz, "epochs":epochs,
            "map50":float(result.box.map50), "recall":float(result.box.mr)})
        db.add(ModelRow(version=f"0.{job_id}.0",path=str(target),metrics=metrics))
        job.status="completed";job.message="Training completed; model registered for review.";job.metrics=metrics;db.commit()
    except Exception as e:
        job.status="failed";job.message=str(e);db.commit()
    finally: db.close()
@app.post("/api/training")
def start_training(p:Train,db:Session=Depends(dbdep)):
    if p.fruit not in ["plum","citrus"] or p.model_size not in ["n","s","m"]: raise HTTPException(400,"Invalid training configuration")
    if not p.scratch and not (DATA / f"yolov8{p.model_size}.pt").is_file():
        raise HTTPException(422,"No local starting weights for this size. Select Nano or train from scratch.")
    if db.query(ImageRow).filter_by(fruit=p.fruit,reviewed=True).count()<10:
        raise HTTPException(422,"Review at least 10 images for this fruit first.")
    if db.query(JobRow).filter(JobRow.status.in_(["running","queued"])).first():
        raise HTTPException(409,"A training job is already pending.")
    j=JobRow(fruit=p.fruit,size=p.model_size,epochs=p.epochs);db.add(j);db.commit();db.refresh(j)
    threading.Thread(target=training_worker,args=(j.id,p.fruit,p.model_size,p.epochs,p.val_fraction,p.frames,p.dot_px,p.scratch),daemon=True).start()
    return {"id":j.id,"status":"queued"}
@app.get("/api/training")
def jobs(db:Session=Depends(dbdep)):
    return [{"id":j.id,"status":j.status,"message":j.message,"epochs":j.epochs,"model_size":j.size,"fruit":j.fruit} for j in db.query(JobRow).order_by(JobRow.id.desc()).all()]
@app.get("/api/models")
def models(db:Session=Depends(dbdep)):
    return [{"id":m.id,"version":m.version,"promoted":m.promoted,"fruit":model_fruit(m),"metrics":json.loads(m.metrics)} for m in db.query(ModelRow).order_by(ModelRow.id.desc()).all()]
@app.post("/api/models/{mid}/promote")
def promote(mid:int,db:Session=Depends(dbdep)):
    m=db.get(ModelRow,mid)
    if not m: raise HTTPException(404,"Model not found")
    for other in db.query(ModelRow).filter_by(promoted=True):
        if model_fruit(other)==model_fruit(m):
            other.promoted=False
    m.promoted=True
    db.commit()
    return {"promoted":True}


# YOLO reuses mutable predictor state, including the score cutoff.
_inference_lock = threading.Lock()


@lru_cache(maxsize=2)
def load_detector(path, modified_ns):
    from ultralytics import YOLO
    model = YOLO(str(path))
    # Older models predate stem_area, bruising/soft_spots or doubles.
    count = len(model.names)
    if count not in (8, 9, 11, len(CLASSES)) or model.names != dict(enumerate(CLASSES[:count])):
        raise HTTPException(409, "Model classes do not match this workspace.")
    return model


def infer(m, image, confidence, cells=None):
    path = DATA / "models" / Path(m.path).name
    if not path.is_file():
        raise HTTPException(409, "Model weights missing")
    with _inference_lock:
        model = load_detector(path, path.stat().st_mtime_ns)
        if not cells:
            cells=[{"bounds":[0,0,*image.size]}]
        detections=[]
        for start in range(0,len(cells),4):
            batch=cells[start:start+4]
            crops=[image.crop(c["bounds"]) for c in batch]
            results=model.predict(crops,conf=confidence,verbose=False)
            for result,cell in zip(results,batch):
                left,top,right,bottom=cell["bounds"]
                for box in result.boxes:
                    cid=int(box.cls[0])
                    x1,y1,x2,y2=box.xyxy[0].tolist()
                    detections.append(dict(class_id=cid,class_name=CLASSES[cid],
                        confidence=float(box.conf[0]),camera=cell.get("camera"),position=cell.get("position"),
                        xyxy=[left+x1,top+y1,left+x2,top+y2]))
        return detections,len(model.names)


@app.post("/api/predict")
def predict(file:UploadFile=File(...),fruit:str="plum",confidence:float=.35,db:Session=Depends(dbdep),image_id:int|None=None):
    if not .05 <= confidence <= .95:
        raise HTTPException(422,"Confidence must be between 5% and 95%.")
    m=next((item for item in db.query(ModelRow).filter_by(promoted=True)
            if model_fruit(item)==fruit),None)
    if not m: raise HTTPException(409,"Promote a model for this fruit first.")
    try:
        with Image.open(file.file) as source:
            image=source.convert("RGB")
    except (OSError,ValueError):
        raise HTTPException(400,"Invalid image file.")
    cells=[]
    if json.loads(m.metrics).get("frames") and 2.7<=image.width/image.height<=5:
        cells,_=views.boundaries(image)
    detections,_=infer(m,image,confidence,cells)
    layout=cells
    if image_id is not None:
        row=db.get(ImageRow,image_id)
        if row and row.fruit==fruit and (row.width,row.height)==image.size:
            layout=camera_views(image_id,db)["views"]
    add_detection_edges(image,layout,detections)
    detections,context=stem.partition(detections)
    # Report class presence once across views. This is not a count of physical defects.
    strongest={}
    for d in detections:
        cid=d["class_id"]
        if cid not in strongest or d["confidence"]>strongest[cid]["confidence"]:
            strongest[cid]=d
    return {"model_version":m.version,"detections":detections,"stem_context":context,"summary":list(strongest.values()),
            "grade":"review_required","note":"Highest score per class across this image. Verify the entire fruit."}
@app.get("/api/stats")
def stats(fruit:str="plum",db:Session=Depends(dbdep)):
    images=db.query(ImageRow).filter_by(fruit=fruit)
    return {"images":images.count(),"reviewed":images.filter_by(reviewed=True).count(),
        "annotations":db.query(BoxRow).join(ImageRow,BoxRow.image_id==ImageRow.id).filter(ImageRow.fruit==fruit).count(),
        "models":sum(model_fruit(m)==fruit for m in db.query(ModelRow)),
        "jobs":db.query(JobRow).filter_by(fruit=fruit).count()}

class SuggestRequest(BaseModel):
    model_id:int
    confidence:float=Field(.35,ge=.05,le=.95)

def model_fruit(m):
    name=Path(m.path).name
    return next((f for f in ("plum","citrus") if name.startswith(f+"_job_")),None)

@app.post("/api/images/{iid}/suggestions")
def suggest(iid:int,p:SuggestRequest,db:Session=Depends(dbdep)):
    row=db.get(ImageRow,iid); m=db.get(ModelRow,p.model_id)
    if not row or not m: raise HTTPException(404,"Image or model not found")
    if model_fruit(m)!=row.fruit: raise HTTPException(409,"Select a model trained for this fruit")
    try:
        layout=camera_views(iid,db)["views"]
        cells=layout if json.loads(m.metrics).get("frames") else []
        with Image.open(DATA/"images"/row.filename) as source:
            image=source.convert("RGB")
            detections,class_count=infer(m,image,p.confidence,cells)
            add_detection_edges(image,layout,detections)
        suggestions=[]
        for detection in detections:
            cid=detection["class_id"]
            x1,y1,x2,y2=detection["xyxy"]
            l,t=max(0,x1/row.width),max(0,y1/row.height)
            r,bot=min(1,x2/row.width),min(1,y2/row.height)
            if 0<=cid<len(CLASSES) and r>l and bot>t:
                suggestions.append(dict(class_id=cid,x_center=(l+r)/2,y_center=(t+bot)/2,width=r-l,height=bot-t,confidence=detection["confidence"]))
                if "edge" in detection:
                    suggestions[-1]["outline"]=[[x/row.width,y/row.height] for x,y in detection["edge"]]
        suggestions,context=stem.partition(suggestions)
        return {"model_version":m.version,"suggestions":suggestions,"stem_context":context,"class_count":class_count}
    except HTTPException:
        raise
    except Exception as e: raise HTTPException(500,f"Inference failed: {e}")
