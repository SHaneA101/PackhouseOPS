"""Reviewed website sources and a small, retrainable TF-IDF passage index."""
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
from io import BytesIO
import json
import math
import re
import sqlite3
import textwrap

from fastapi import APIRouter, HTTPException, Response
from PIL import Image, ImageOps
from pydantic import BaseModel, Field
from .web_source import download, preview, public_url, MAX_TEXT


class Link(BaseModel):
    url: str = Field(min_length=1,max_length=2048)


class Lesson(Link):
    title: str = Field(min_length=1,max_length=150)
    text: str = Field(min_length=1,max_length=MAX_TEXT)
    revision: str | None = None


class Query(BaseModel):
    query: str = Field(max_length=300)


def terms(text):
    ignored=set("what where when how are does for that with the and from this should can which about".split())
    return [word.rstrip("s") if len(word)>4 else word for word in re.findall(r"[^\W_]{2,48}", text.casefold()) if word not in ignored]


def fit(rows):
    passages=[]
    frequency=Counter()
    for url,title,text in rows:
        for excerpt in textwrap.wrap(" ".join(text.split()),480):
            counts=Counter(terms(excerpt))
            counts.update(terms(title)*2)
            if not counts:
                continue
            frequency.update(counts.keys())
            passages.append(dict(url=url,title=title,text=excerpt,counts=counts))
    idf={word:math.log((len(passages)+1)/(n+1))+1 for word,n in frequency.items()}
    for entry in passages:
        weights={w:(1+math.log(n))*idf[w] for w,n in entry.pop("counts").items()}
        norm=math.hypot(*weights.values())
        entry["vector"]={w:round(v/norm,6) for w,v in weights.items()}
    return dict(idf=idf,passages=passages)


def rank(model,query):
    words=set(terms(query))
    best={}
    for passage in model["passages"]:
        vector=passage["vector"]
        score=sum(vector.get(w,0)*model["idf"].get(w,0) for w in words)
        if score and score>best.get(passage["url"],(0,))[0]:
            best[passage["url"]]=(score,{k:passage[k] for k in ("url","title","text")})
    return [entry for _,entry in sorted(best.values(),key=lambda item:-item[0])[:4]]


class Library:
    def __init__(self,path):
        self.path=path
        with closing(sqlite3.connect(path)) as db:
            db.executescript("""
              CREATE TABLE IF NOT EXISTS sources(url TEXT PRIMARY KEY,title TEXT,body TEXT,revision TEXT);
              CREATE TABLE IF NOT EXISTS trained(id INTEGER PRIMARY KEY,model TEXT);
            """)

    def sources(self):
        with closing(sqlite3.connect(self.path)) as db:
            db.row_factory=sqlite3.Row
            return [dict(row) for row in db.execute("SELECT url,title,body AS text,revision FROM sources ORDER BY revision DESC")]

    def change(self,lesson,remove=False):
        url=public_url(lesson.url)
        with closing(sqlite3.connect(self.path,timeout=15)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row=db.execute("SELECT revision FROM sources WHERE url=?",(url,)).fetchone()
            if (row[0] if row else None)!=lesson.revision:
                raise HTTPException(409,"This page has already been saved or changed. Reload and edit its saved entry.")
            if remove:
                db.execute("DELETE FROM sources WHERE url=?",(url,))
            else:
                if not lesson.title.strip() or not terms(lesson.text):
                    raise HTTPException(422,"Enter a title and readable text before training.")
                if not row and db.execute("SELECT count(*) FROM sources").fetchone()[0]>=100:
                    raise HTTPException(409,"This local library holds 100 pages. Remove an older source first.")
                db.execute("INSERT OR REPLACE INTO sources VALUES(?,?,?,?)",
                           (url,lesson.title.strip(),lesson.text.strip(),datetime.now(timezone.utc).isoformat()))
            model=fit(db.execute("SELECT url,title,body FROM sources"))
            db.execute("INSERT OR REPLACE INTO trained VALUES(1,?)",(json.dumps(model,ensure_ascii=False),))
        return {"url":url,"passages":len(model["passages"])}

    def search(self,query):
        with closing(sqlite3.connect(self.path)) as db:
            row=db.execute("SELECT model FROM trained WHERE id=1").fetchone()
            return rank(json.loads(row[0]),query) if row else []


def learning_routes(data):
    library=Library(data/"website-guide.db")
    router=APIRouter(prefix="/api/learning")

    @router.get("")
    def sources():
        return library.sources()

    @router.post("/preview")
    def read_page(link: Link):
        return preview(link.url)

    @router.post("/train")
    def train(lesson: Lesson):
        return library.change(lesson)

    @router.post("/remove")
    def remove(lesson: Lesson):
        return library.change(lesson,remove=True)

    @router.post("/search")
    def search(query: Query):
        return library.search(query.query)

    @router.post("/photo")
    def photo(link: Link):
        _,raw=download(link.url,image=True)
        try:
            with Image.open(BytesIO(raw),formats=("JPEG","PNG","WEBP")) as image:
                if image.width*image.height>18_000_000:
                    raise HTTPException(413,"Please use an image under 18 megapixels.")
                output=BytesIO()
                ImageOps.exif_transpose(image).convert("RGB").save(output,"JPEG",quality=95)
                return Response(output.getvalue(),media_type="image/jpeg")
        except (Image.DecompressionBombError,OSError,ValueError) as exc:
            raise HTTPException(422,"Could not decode this photo.") from exc
    return router

