"""Create the integrated workspace once without modifying the source archive."""
import os
import shutil
import sqlite3
from pathlib import Path

workspace = Path(__file__).resolve().parents[3] / "PACK-OS-AI-Fruit-Intelligence-MVP"
source = workspace / "PACK-OS-AI-Fruit-Intelligence-Phase3" / "backend" / "data"
dest = Path(os.environ.get("DATA_DIR", workspace / "Packhouse-Data")).resolve()
if (dest / "fruit_ai.db").exists():
    raise SystemExit("Workspace already exists. No changes made.")
if not (source / "fruit_ai.db").is_file():
    raise SystemExit("Missing Phase3 database.")
dest.mkdir(parents=True, exist_ok=True)
for folder in ("images", "previews", "batches", "labels", "models"):
    target = dest / folder
    target.mkdir(exist_ok=True)
    for path in (source / folder).iterdir():
        if path.is_file():
            shutil.copy2(path, target / path.name)
shutil.copy2(source.parents[1]/"frontend"/"rubySun.json",dest/"batches"/"rubySun.json")
shutil.copy2(source.parent/"yolov8n.pt",dest/"yolov8n.pt")
with sqlite3.connect((source / "fruit_ai.db").as_uri()+"?mode=ro", uri=True) as original, sqlite3.connect(dest/"fruit_ai.db") as db:
    original.backup(db)
    db.execute("UPDATE jobs SET status='interrupted', message='Incomplete in source archive' WHERE status IN ('running','queued')")
    for mid, path in db.execute("SELECT id,path FROM models").fetchall():
        db.execute("UPDATE models SET path=? WHERE id=?", (str(dest/"models"/Path(path).name),mid))
print(dest)
