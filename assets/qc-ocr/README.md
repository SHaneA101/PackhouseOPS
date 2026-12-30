# PACK OS QC reader

Self-hosted browser dependencies for Upload Sheet Image. The worker reads the English LSTM data from this directory. No API key or external inference endpoint is used.

- tesseract.js 7.0.0, dist/tesseract.esm.min.js, dist/worker.min.js and distribution notices
- tesseract.js-core 7.0.0, tesseract-core-lstm.wasm.js (portable build)
- @tesseract.js-data/eng 1.0.0, 4.0.0_best_int/eng.traineddata.gz

Keep the model compressed. Serve it as a static file. Preserve the license files when updating these packages.

The reader expects paired Brix and Pressure groups, matching size headings and fruit rows numbered 1 to 10. Review handwritten values, decimal separators, the date and blank cells against the original before saving. Images and results are saved using the existing QC Supabase workflow.
