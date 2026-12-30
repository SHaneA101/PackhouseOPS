(() => {
  const $ = id => document.getElementById(id);

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);

  const round2 = value => Math.round(value * 100) / 100;
  const formatAvg = value => (value === null || value === undefined || !Number.isFinite(value) ? '—' : value.toFixed(2));

  const parsePressureCell = text => {
    const cleaned = String(text ?? '').trim();
    if (!cleaned) return [];
    return cleaned
      .split(/[\s/;|]+/)
      .filter(Boolean)
      .map(part => Number(part.replace(',', '.')))
      .filter(n => Number.isFinite(n) && n >= 0 && n <= 40);
  };

  const parseBrixCell = text => {
    const cleaned = String(text ?? '').trim().replace(',', '.');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 && n <= 40 ? n : null;
  };

  const compressImageToDataUrl = file => new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Cannot read this photo. Try a JPEG or PNG.'));
    };
    img.onload = () => {
      try {
        const scale = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', 0.9);
        if (!data.startsWith('data:image/jpeg;')) throw new Error('Try a smaller photo.');
        resolve(data);
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.src = url;
  });

  const computeCountStats = countEntry => {
    const brixValues = (countEntry.brixReadings || []).filter(v => typeof v === 'number' && Number.isFinite(v));
    const fruitPressures = (countEntry.pressureRows || [])
      .map(row => {
        const readings = (row.readings || []).filter(v => typeof v === 'number' && Number.isFinite(v));
        return readings.length ? readings.reduce((sum, v) => sum + v, 0) / readings.length : null;
      })
      .filter(v => v !== null);

    return {
      count: countEntry.count,
      brixCount: brixValues.length,
      brixAverage: brixValues.length ? round2(brixValues.reduce((sum, v) => sum + v, 0) / brixValues.length) : null,
      pressureFruitCount: fruitPressures.length,
      pressureAverage: fruitPressures.length ? round2(fruitPressures.reduce((sum, v) => sum + v, 0) / fruitPressures.length) : null,
    };
  };

  const DEFAULT_SIZE_OPTIONS = {
    'Stone Fruit': ['4A', 'AAA', 'AA', 'A', 'B', 'C', 'D', 'E'],
    'Soft Citrus': ['4X', '1XXX', '1XX', '1X', '1', '2', '3', '4', '5', '6'],
    'Hard Citrus': ['56', '64', '75', '88', '100', '113', '138', '162', '189', '216'],
  };

  const buildEmptyReport = (crop = 'Stone Fruit') => {
    const defaultCounts = window.SIZE_OPTIONS?.[crop] || DEFAULT_SIZE_OPTIONS[crop] || ['1', '2', '3', '4'];
    return {
      fileName: 'Manual 10-fruit sheet',
      imageDataUrl: '',
      reportTitle: `Internal test – ${crop}`,
      cropCategory: crop,
      producer: '',
      code: '',
      variety: '',
      cultivar: '',
      orchard: '',
      date: new Date().toISOString().slice(0, 10),
      receiverNr: '',
      notes: '',
      counts: defaultCounts.map(count => ({
        count,
        brixReadings: Array(10).fill(null),
        pressureRows: Array.from({ length: 10 }, (_, idx) => ({ fruit: idx + 1, readings: [] })),
      })),
    };
  };

  let reports = [];
  let activeIndex = 0;

  const currentReport = () => reports[activeIndex] || null;

  const renderPanel = () => {
    const panel = $('qcImagePanel');
    if (!panel) return;
    const report = currentReport();
    if (!report) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    $('qcSheetStatus').textContent = [
      report.manualReason || (report.model ? `Read by ${report.model}. Check each reading against the photo, especially handwriting and decimals.` : ''),
      report.dateDefaulted ? 'No date was recognised. Verify the selected date.' : '',
    ].filter(Boolean).join(' ');

    const tabs = $('qcReportTabs');
    tabs.innerHTML = reports.length > 1
      ? reports.map((item, idx) => `<button type="button" class="btn ${idx === activeIndex ? 'btn-primary' : ''}" data-report-idx="${idx}">${escapeHtml(item.fileName || `Sheet ${idx + 1}`)}</button>`).join('')
      : '';

    const previewImg = $('qcSheetPreview');
    if (report.imageDataUrl) {
      previewImg.src = report.imageDataUrl;
      previewImg.hidden = false;
    } else {
      previewImg.removeAttribute('src');
      previewImg.hidden = true;
    }

    $('extDate').value = report.date || new Date().toISOString().slice(0, 10);
    $('extCrop').value = report.cropCategory || 'Stone Fruit';
    $('extProducer').value = report.producer || '';
    $('extCode').value = report.code || '';
    $('extVariety').value = report.variety || (report.cultivar || '');
    $('extOrchard').value = report.orchard || '';
    $('extReceiver').value = report.receiverNr || '';
    $('extNotes').value = report.notes || '';

    renderSummariesAndGrid(report);
  };

  const renderSummariesAndGrid = report => {
    const stats = report.counts.map(computeCountStats);
    const summaryBody = $('qcCountSummaryBody');
    summaryBody.innerHTML = stats.length
      ? stats.map(item => `<tr>
          <td><strong>${escapeHtml(item.count)}</strong></td>
          <td>${item.brixCount}</td>
          <td><strong>${item.brixAverage !== null ? `${formatAvg(item.brixAverage)} °Bx` : '—'}</strong></td>
          <td>${item.pressureFruitCount}</td>
          <td><strong>${item.pressureAverage !== null ? formatAvg(item.pressureAverage) : '—'}</strong></td>
        </tr>`).join('')
      : '<tr><td colspan="5" class="empty">No count readings extracted yet.</td></tr>';

    const rawHost = $('qcRawGridHost');
    if (!report.counts.length) {
      rawHost.innerHTML = '';
      return;
    }

    const brixHeaders = report.counts.map(c => `<th>${escapeHtml(c.count)} Brix</th>`).join('');
    const pressHeaders = report.counts.map(c => `<th>${escapeHtml(c.count)} Press</th>`).join('');
    const rowsHtml = Array.from({ length: 10 }, (_, rowIdx) => {
      const brixCells = report.counts.map((c, cIdx) => {
        const val = c.brixReadings?.[rowIdx];
        return `<td><input type="text" inputmode="decimal" class="qc-raw-input" data-kind="brix" data-count-idx="${cIdx}" data-row-idx="${rowIdx}" value="${val ?? ''}" placeholder="—"></td>`;
      }).join('');
      const pressCells = report.counts.map((c, cIdx) => {
        const readings = c.pressureRows?.[rowIdx]?.readings || [];
        const text = readings.length ? readings.join(' / ') : '';
        return `<td><input type="text" class="qc-raw-input" data-kind="pressure" data-count-idx="${cIdx}" data-row-idx="${rowIdx}" value="${escapeHtml(text)}" placeholder="e.g. 6 / 7"></td>`;
      }).join('');
      return `<tr><td class="qc-fruit-num">#${rowIdx + 1}</td>${brixCells}${pressCells}</tr>`;
    }).join('');

    rawHost.innerHTML = `<table><thead><tr><th>Fruit</th>${brixHeaders}${pressHeaders}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
  };

  const syncHeaderInputsToReport = report => {
    report.date = $('extDate').value || new Date().toISOString().slice(0, 10);
    report.cropCategory = $('extCrop').value || 'Stone Fruit';
    report.producer = $('extProducer').value.trim();
    report.code = $('extCode').value.trim();
    report.variety = $('extVariety').value.trim();
    report.orchard = $('extOrchard').value.trim();
    report.receiverNr = $('extReceiver').value.trim();
    report.notes = $('extNotes').value.trim();
  };

  const buildSizeBreakdownFromReport = report => {
    const breakdown = {};
    report.counts.forEach(item => {
      const stat = computeCountStats(item);
      const count = Math.max(stat.brixCount, stat.pressureFruitCount);
      if (!count && stat.brixAverage === null && stat.pressureAverage === null) return;
      breakdown[item.count] = {
        count: count ? String(count) : '',
        brix: stat.brixAverage !== null ? String(stat.brixAverage) : '',
        pressure: stat.pressureAverage !== null ? String(stat.pressureAverage) : '',
        color: '',
      };
    });
    return breakdown;
  };

  // The packhouse LAN can serve this page over HTTP, where randomUUID is unavailable.
  const newSheetId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  let applied = null;
  let saving = false;
  const detach = () => {
    applied = null;
    $('qcApplied').hidden = true;
    $('qcAppliedName').textContent = '';
  };

  const persistSheet = async (record, report) => {
    if (saving) return;
    saving = true;
    const buttons = ['saveBtn', 'saveExtractedBtn', 'applyExtractedBtn', 'detachSheet'].map($);
    buttons.forEach(button => { button.disabled = true; });
    window.setStatus('Saving QC sheet to Supabase…');
    try {
      const client = await window.packhouseSupabaseReady;
      const { data, error } = await client.auth.getUser();
      if (error || !data?.user) throw new Error('Sign in to save QC sheets.');
      const save = report.save;
      if (save.complete) throw new Error('This sheet has already been saved.');
      record.id = save.id;
      record.receiverNr = report.receiverNr;
      record.notes = report.notes;
      record.cultivar = report.cultivar || '';
      record.sheet = {
        fileName: report.fileName, reportTitle: report.reportTitle, model: report.model,
        producer: report.producer, orchard: report.orchard,
        counts: report.counts.map(({ count, brixReadings, pressureRows }) => ({
          count, brixReadings: [...brixReadings],
          pressureRows: pressureRows.map(({ fruit, readings }) => ({ fruit, readings: [...readings] })),
        })),
      };
      if (report.imageDataUrl) {
        const path = `${data.user.id}/${save.id}.jpg`;
        if (save.path !== path) {
          const photo = await (await fetch(report.imageDataUrl)).blob();
          const { error } = await client.storage.from('qc-sheets').upload(path, photo, {
            contentType: 'image/jpeg', upsert: false,
          });
          if (error && error.error !== 'Duplicate' && String(error.statusCode) !== '409') throw error;
          save.path = path;
        }
        record.sheetPath = path;
      }
      await window.commitQcSheet(record);
      save.complete = true;
      if (applied?.save === save) {
        detach();
        window.clearForm();
      }
      window.setStatus(record.sheetPath ? 'QC result and photo saved to Supabase' : 'QC result saved to Supabase', 'success');
    } catch (error) {
      window.setStatus(`QC save failed. ${error.message || 'Check your connection and retry.'}`, 'error');
    } finally {
      buttons.forEach(button => { button.disabled = false; });
      saving = false;
    }
  };

  window.saveAppliedQcSheet = record => {
    if (!applied) return false;
    persistSheet(record, applied);
    return true;
  };

  const viewPhoto = async button => {
    const id = button.parentElement.querySelector('.delete').dataset.id;
    const path = window.readResults().find(row => row.id === id)?.sheetPath;
    if (!path) return;
    button.disabled = true;
    try {
      const client = await window.packhouseSupabaseReady;
      const { data, error } = await client.storage.from('qc-sheets').download(path);
      if (error) throw error;
      const dialog = $('qcPhotoDialog');
      const url = URL.createObjectURL(data);
      dialog.querySelector('img').src = url;
      dialog.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
      dialog.showModal();
    } catch (error) {
      window.setStatus(`Cannot open QC photo. ${error.message}`, 'error');
    } finally {
      button.disabled = false;
    }
  };

  const applyReportToForm = () => {
    const report = currentReport();
    if (!report) return;
    syncHeaderInputsToReport(report);

    report.save ||= { id: newSheetId() };
    if (report.save.complete) return window.setStatus('This sheet has already been saved.', 'error');
    applied = { ...report, counts: structuredClone(report.counts) };
    $('qcAppliedName').textContent = `Attached sheet · ${report.fileName}`;
    $('qcApplied').hidden = false;
    $('sampleDate').value = report.date;
    $('cropType').value = report.cropCategory;
    $('variety').value = report.variety;
    $('lot').value = [report.producer, report.orchard].filter(Boolean).join(' · ');
    if ($('puc')) $('puc').value = report.code;

    const breakdown = buildSizeBreakdownFromReport(report);
    const maxFruit = Math.max(0, ...Object.values(breakdown).map(v => Number(v.count) || 0));
    if (maxFruit > 0) $('sampleSize').value = String(maxFruit);

    if (typeof window.renderSizeBreakdown === 'function') {
      window.renderSizeBreakdown(breakdown);
    }
    window.setStatus?.('Extracted report averages loaded into the QC form — review and click Save QC result', 'success');
    $('sampleDate')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const saveReportDirectly = () => {
    const report = currentReport();
    if (!report) return;
    syncHeaderInputsToReport(report);

    const breakdown = buildSizeBreakdownFromReport(report);
    if (!Object.keys(breakdown).length) {
      window.setStatus?.('No valid Brix or Pressure readings to save', 'error');
      return;
    }
    const maxFruit = Math.max(0, ...Object.values(breakdown).map(v => Number(v.count) || 0));
    const lotLabel = [report.producer, report.orchard].filter(Boolean).join(' · ');
    const record = window.normalizeRow({
      date: report.date,
      crop: report.cropCategory,
      variety: report.variety,
      lot: lotLabel,
      puc: report.code,
      sampleSize: maxFruit || 10,
      sizeBreakdown: breakdown,
    });
    report.save ||= { id: newSheetId() };
    persistSheet(record, report);
  };

  const handleImageFiles = async fileList => {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const uploadBtn = $('uploadImageBtn');
    const sheetBtn = $('manualSheetBtn');
    if (uploadBtn) uploadBtn.disabled = true;
    if (sheetBtn) sheetBtn.disabled = true;

    const extracted = [];
    const errors = [];

    try {
      const options = typeof SIZE_OPTIONS === 'undefined' ? DEFAULT_SIZE_OPTIONS : SIZE_OPTIONS;

      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        window.setStatus?.(`PACK OS is reading sheet ${idx + 1} of ${files.length} (${file.name})…`);
        let imageDataUrl;
        try {
          imageDataUrl = await compressImageToDataUrl(file);
          const { readSheet } = await import('./qc-sheet-reader.js');
          const data = await readSheet(imageDataUrl, $('cropType').value, options);
          if (!data.counts.length) {
            data.counts = buildEmptyReport(data.cropCategory).counts;
            data.manualReason = 'PACK OS could not match the readings to numbered rows and sizes. Check the header and enter readings manually.';
            errors.push(`${file.name}: ${data.manualReason}`);
          }
          extracted.push({
            ...data,
            fileName: file.name,
            imageDataUrl,
            dateDefaulted: !data.date,
            date: data.date || $('sampleDate')?.value || new Date().toISOString().slice(0, 10),
          });
        } catch (err) {
          const reason = err?.message || 'The local PACK OS reader could not start.';
          errors.push(`${file.name}: ${reason}`);
          if (imageDataUrl) {
            extracted.push({
              ...buildEmptyReport($('cropType')?.value),
              fileName: file.name,
              imageDataUrl,
              manualReason: 'PACK OS could not read this sheet. Enter readings manually or retry.',
            });
          }
        }
      }

      if (extracted.length) {
        reports = extracted;
        activeIndex = 0;
        renderPanel();
        $('qcImagePanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      if (errors.length) {
        window.setStatus?.(`Image extraction note: ${errors.join(' | ')}`, 'error');
      } else {
        window.setStatus?.(`Extracted ${extracted.length} QC sheet image(s) — verify averages below`, 'success');
      }
    } catch (error) {
      window.setStatus?.(error.message || 'Could not extract QC sheet image', 'error');
    } finally {
      if (uploadBtn) uploadBtn.disabled = false;
      if (sheetBtn) sheetBtn.disabled = false;
    }
  };

  const initialize = () => {
    const uploadImageBtn = $('uploadImageBtn');
    const imageInput = $('imageInput');
    const manualSheetBtn = $('manualSheetBtn');
    if (!uploadImageBtn || !imageInput) return;

    $('detachSheet').addEventListener('click', detach);
    $('resultsBody').addEventListener('click', event => {
      const button = event.target.closest('.qc-photo');
      if (button) viewPhoto(button);
    });
    uploadImageBtn.addEventListener('click', () => imageInput.click());
    imageInput.addEventListener('change', event => {
      handleImageFiles(event.target.files);
      event.target.value = '';
    });

    manualSheetBtn?.addEventListener('click', () => {
      reports = [buildEmptyReport($('cropType')?.value || 'Stone Fruit')];
      activeIndex = 0;
      renderPanel();
      $('qcImagePanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.setStatus?.('Enter 10-fruit Brix and Pressure readings below to auto-calculate averages per count');
    });

    $('extCrop')?.addEventListener('change', () => {
      const report = currentReport();
      if (!report || Object.keys(buildSizeBreakdownFromReport(report)).length) return;
      report.counts = buildEmptyReport($('extCrop').value).counts;
      renderSummariesAndGrid(report);
    });

    $('qcReportTabs')?.addEventListener('click', event => {
      const btn = event.target.closest('button[data-report-idx]');
      if (!btn) return;
      const current = currentReport();
      if (current) syncHeaderInputsToReport(current);
      activeIndex = Number(btn.dataset.reportIdx) || 0;
      renderPanel();
    });

    $('qcRawGridHost')?.addEventListener('input', event => {
      const input = event.target.closest('input.qc-raw-input');
      const report = currentReport();
      if (!input || !report) return;
      const countIdx = Number(input.dataset.countIdx);
      const rowIdx = Number(input.dataset.rowIdx);
      const targetCount = report.counts[countIdx];
      if (!targetCount) return;

      if (input.dataset.kind === 'brix') {
        targetCount.brixReadings[rowIdx] = parseBrixCell(input.value);
      } else if (input.dataset.kind === 'pressure') {
        targetCount.pressureRows[rowIdx] = {
          fruit: rowIdx + 1,
          readings: parsePressureCell(input.value),
        };
      }

      // Refresh summary table only so typing in grid doesn't lose cursor focus
      const stats = report.counts.map(computeCountStats);
      $('qcCountSummaryBody').innerHTML = stats.map(item => `<tr>
        <td><strong>${escapeHtml(item.count)}</strong></td>
        <td>${item.brixCount}</td>
        <td><strong>${item.brixAverage !== null ? `${formatAvg(item.brixAverage)} °Bx` : '—'}</strong></td>
        <td>${item.pressureFruitCount}</td>
        <td><strong>${item.pressureAverage !== null ? formatAvg(item.pressureAverage) : '—'}</strong></td>
      </tr>`).join('');
    });

    $('applyExtractedBtn')?.addEventListener('click', applyReportToForm);
    $('saveExtractedBtn')?.addEventListener('click', saveReportDirectly);
    $('dismissExtractedBtn')?.addEventListener('click', () => {
      reports = [];
      renderPanel();
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }
})();
