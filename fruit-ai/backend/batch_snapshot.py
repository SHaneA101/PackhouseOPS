"""Read-only local annotation snapshot and model training provenance."""
import json
import sqlite3
import sys
from pathlib import Path

root = Path(__file__).resolve().parent / "data"
fruit, version = sys.argv[1:]
assert fruit in ('plum', 'citrus') and version.split('.')[1].isdigit()
directory = root / "datasets" / f"{fruit}_job_{version.split('.')[1]}" / "images"
db = sqlite3.connect((root / 'fruit_ai.db').as_uri()+'?mode=ro',uri=True)
db.row_factory=sqlite3.Row
db.execute('BEGIN')
rows={r['id']:dict(r,marks=[]) for r in db.execute(
    'SELECT id,filename,original_name,reviewed FROM images WHERE fruit=?',(fruit,))}
for mark in db.execute('SELECT image_id,class_id,xc,yc,w,h FROM boxes'):
    image=rows.get(mark['image_id'])
    if image and image['reviewed']:
        image['marks'].append(dict(mark))
db.close()
split={p.name:p.parent.name for p in directory.glob('*/*') if p.is_file() and p.suffix!='.cache'}
for row in rows.values():
    row['split']=split.get(row['filename'])
print(json.dumps(rows))
