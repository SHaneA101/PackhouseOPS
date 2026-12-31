# PACK OS integration

Open **Fruit Intelligence** on the operations dashboard or **Inspect fruit with PACK OS** from QC. The QC sheet reader still handles paperwork. PACK OS takes fruit images and returns visual inspection suggestions. It does not measure Brix or pressure or control sorting equipment.

## Production

Open https://packhouse-operations.com/Pages/fruit-intelligence.html and select AI Training. The site checks for the manager-only gateway at api.packhouse-operations.com before connecting. Deploy this same revision on the Windows API host and restart Node to enable remote training. GitHub Pages publishes the browser app only.

If the remote gateway is unavailable, a manager on the training PC can choose Connect to this workstation. Only use this option with the trusted Packhouse service running on localhost port 3000. Allow local network access if prompted. This selection lasts until the page reloads. Training runs on the selected backend and uses its own data folder.

## Local installation

Run the existing Node app with `npm start`. Open `http://localhost:3000/Pages/fruit-intelligence.html`. Use the web server for the React module and the guide. Node launches the Python worker on a private loopback port when an authorized request first arrives. There is no separate Vite or Uvicorn server to start.

Only users with the exact Supabase manager role can open PACK OS. The gateway checks has_role on every request, including reads, training and promotion. The model registry and images live on the Windows machine. They are shared by clients of that backend. Use a single backend instance per data folder.

The sibling folder PACK-OS-AI-Fruit-Intelligence-MVP contains the supplied Phase3 distribution, whose README identifies it as Phase 4. The integrated workspace is in Packhouse-Data alongside that distribution. Keep this private folder outside the site and back it up before moving machines. It is a separate snapshot. Future changes in the source folders do not sync automatically.

On a fresh installation with the supplied archive in place, run `py -3.11 fruit-ai/backend/import_archive.py` once. It refuses to overwrite an existing database. The importer copies the indexed photos, previews, labels, weights and grading references. It omits old training runs and dataset exports. By default Node uses Phase3's backend/.venv/Scripts/python.exe. Override FRUIT_AI_PYTHON and FRUIT_AI_DATA in the server environment if necessary. A new Python 3.11 environment needs fruit-ai/backend/requirements.txt.

## Working with the AI

1. Choose a project. The imported data covers plums. Citrus needs its own reviewed examples.
2. Open Dataset Manager, select a photo, label it in Annotation Studio and mark it reviewed.
3. In AI Training choose random initialization or local pretrained weights. Training splits images by capture. Leave the backend running until completion.
4. Check validation and independent fruit before promoting any candidate in Model Registry. The imported active model has poor recall. Confirm every inspection manually.
5. Live Inspection accepts a photo or a batch. The Grading Engine separates GlobalScan replay from AI estimates.

The PACK OS Guide is a local TF-IDF workflow finder. Use Ctrl+K or the guide button. It ranks page controls and curated task descriptions. The Workflows tab cannot answer questions about live records or make changes. Edit server/train-guide.js and run `npm run train:guide` after changing workflows.

## Development

Run `npm --prefix fruit-ai/frontend ci` then `npm run build:fruit` to rebuild the checked-in web assets. For the grading unit test only, keep the supplied frontend/rubySun.json in fruit-ai/frontend (ignored by git). Runtime grading loads its data through the authenticated API.

Run `node --test server/*.test.js fruit-ai/frontend/*.test.mjs`. From fruit-ai/backend run `python -m unittest discover` with the Python environment above.


## Website Learning

Open Fruit Intelligence, choose Website Learning and enter one public HTTPS link. Preview the page or paste an excerpt you have permission to reuse. Review the title and text, then select Train guide. The local server stores up to 100 approved sources of 30,000 characters each and rebuilds a TF-IDF passage index in Packhouse-Data/website-guide.db. Edits and removals retrain the index. Back up this file with the fruit project. The Website learning tab in PACK OS Guide sends search terms to your packhouse server and returns matching excerpts with source links. It does not execute page content or follow links recursively.

The photo picker lists up to 24 image links, or accepts a direct JPEG, PNG or WebP link. Check project and reuse rights before importing. Previewed photos are decoded and saved as JPEGs without webpage metadata. Imported photos keep their source and image links in fruit_ai.db. They must be annotated and marked reviewed before training. Removing a text source does not remove imported photos.

QC view permits reading and searching approved text. QC write is required to fetch external links, change sources or add photos. Avoid private links and URLs containing credentials. JavaScript-only sites, PDFs and sites blocking automated reads may require manual excerpts.
