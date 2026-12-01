const reportElement = document.getElementById('packoutReport');
const reportStatus = document.getElementById('reportStatus');
const printButton = document.getElementById('printReport');

function escapeHtml(value) {
  return String(value ?? '—').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function formatNumber(value, digits = 2) {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : '—';
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? escapeHtml(value)
    : date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
}

function percent(value, total) {
  return Number(total) > 0 ? (Number(value || 0) / Number(total)) * 100 : null;
}

function renderReport(data) {
  const { header, bins, packout, sizeDistribution, gradeSummary, totals } = data;
  const packoutRows = packout.map(row => `
    <tr>
      <td>${escapeHtml(row.variety)}</td>
      <td>${escapeHtml(row.grade)}</td>
      <td>${escapeHtml(row.channel)}</td>
      <td>${escapeHtml(row.pack)}</td>
      <td>${escapeHtml(row.mark)}</td>
      <td>${escapeHtml(row.targetMarket)}</td>
      <td>${escapeHtml(row.inventoryCode)}</td>
      <td>${escapeHtml(row.sizeCount)}</td>
      <td class="numeric">${formatNumber(row.cartons, 0)}</td>
      <td class="numeric">${formatNumber(row.kilograms)}</td>
      <td class="numeric">${formatNumber(percent(row.kilograms, totals.tippedKg))}%</td>
    </tr>`).join('');
  const binRows = bins.map(row => `
    <tr>
      <td>${escapeHtml(row.binType)}</td>
      <td>${escapeHtml(row.grade)}</td>
      <td>${escapeHtml(row.orchard)}</td>
      <td class="numeric">${formatNumber(row.quantity, 0)}</td>
      <td class="numeric">${formatNumber(row.kilograms)}</td>
      <td class="numeric">${formatNumber(row.averageKg)}</td>
    </tr>`).join('');
  const gradeRows = gradeSummary.map(row => `
    <tr><td>${escapeHtml(row.grade)}</td><td class="numeric">${formatNumber(row.kilograms)}</td><td class="numeric">${formatNumber(row.percentTipped)}%</td></tr>
  `).join('');
  const sizeRows = sizeDistribution.map(row => `
    <tr>
      <td>${escapeHtml(row.sizeCount)}</td>
      <td class="numeric">${formatNumber(row.cartons, 0)}</td>
      <td class="numeric">${formatNumber(percent(row.cartons, totals.cartons))}%</td>
      <td class="numeric">${formatNumber(row.kilograms)}</td>
      <td class="numeric">${formatNumber(percent(row.kilograms, totals.packedKg))}%</td>
    </tr>`).join('');
  const reportGenerated = new Date(data.fetchedAt);

  reportElement.innerHTML = `
    <header class="report-title">
      <p class="report-kicker">Packhouse Operations</p>
      <h1>Production Run Packout</h1>
      <p>UNIPACK FRUIT (PTY) LTD · Packhouse</p>
    </header>
    <section class="run-identity" aria-label="Run details">
      <div><span>Producer</span><strong>${escapeHtml(header.producerCode)}</strong><small>${escapeHtml(header.producerName || 'Producer name unavailable')}</small></div>
      <div><span>Run type / pool</span><strong>${escapeHtml(header.runType)}${header.pool ? ` / ${escapeHtml(header.pool)}` : ''}</strong></div>
      <div><span>Run number</span><strong>${escapeHtml(header.runNumber)} · ${escapeHtml(header.season)}</strong></div>
      <div><span>Start date</span><strong>${formatDateTime(header.startDateTime)}</strong></div>
    </section>
    <section class="report-section">
      <h2>Pack Summary</h2>
      <div class="summary-pair"><span>Fruit type: <b>${escapeHtml(header.commodity)}</b></span><span>Actual variety: <b>${escapeHtml(header.variety || header.tippedVariety)}</b></span></div>
      <div class="report-table-wrap">
        <table class="report-table summary-table">
          <thead><tr><th>Grade / metric</th><th class="numeric">Kg</th><th class="numeric">% tipped</th></tr></thead>
          <tbody>
            ${gradeRows || '<tr><td colspan="3">No packout grade totals recorded.</td></tr>'}
            <tr class="total-row"><th>Total kgs packed</th><td class="numeric">${formatNumber(totals.packedKg)}</td><td class="numeric">${formatNumber(totals.packoutPercent)}%</td></tr>
            <tr><td>Rebins</td><td class="numeric">${formatNumber(header.kgsRebinned)}</td><td class="numeric">${formatNumber(percent(header.kgsRebinned, totals.tippedKg))}%</td></tr>
            <tr><td>Off-grade kg</td><td class="numeric">${formatNumber(header.offGradeKg)}</td><td class="numeric">${formatNumber(percent(header.offGradeKg, totals.tippedKg))}%</td></tr>
            <tr><td>Rejected kg</td><td class="numeric">${formatNumber(header.rejectedKg)}</td><td class="numeric">${formatNumber(percent(header.rejectedKg, totals.tippedKg))}%</td></tr>
            <tr><td>Packout variance</td><td class="numeric">${formatNumber(header.packoutVariance)}</td><td class="numeric">${formatNumber(percent(header.packoutVariance, totals.tippedKg))}%</td></tr>
            <tr class="total-row"><th>Total kg tipped</th><td class="numeric">${formatNumber(totals.tippedKg)}</td><td class="numeric">100.00%</td></tr>
          </tbody>
        </table>
      </div>
      <p class="report-note">${formatNumber(totals.binQuantity, 0)} bins tipped · ${formatNumber(totals.cartons, 0)} cartons packed</p>
    </section>
    <section class="report-section">
      <h2>Bin Tipping</h2>
      <div class="report-table-wrap">
        <table class="report-table">
          <thead><tr><th>Bin type</th><th>Grade</th><th>Orchard</th><th class="numeric">Quantity</th><th class="numeric">Kilograms</th><th class="numeric">Average kg</th></tr></thead>
          <tbody>${binRows || '<tr><td colspan="6">No tipped-bin details recorded.</td></tr>'}</tbody>
          ${bins.length ? `<tfoot><tr class="total-row"><th colspan="3">Totals</th><td class="numeric">${formatNumber(totals.binQuantity, 0)}</td><td class="numeric">${formatNumber(totals.tippedKg)}</td><td class="numeric">${formatNumber(totals.binQuantity ? totals.tippedKg / totals.binQuantity : 0)}</td></tr></tfoot>` : ''}
        </table>
      </div>
    </section>
    <section class="report-section">
      <h2>Packout</h2>
      <div class="report-table-wrap">
        <table class="report-table">
          <thead><tr><th>Variety</th><th>Grade</th><th>Channel</th><th>Pack</th><th>Mark</th><th>Target market</th><th>Inventory</th><th>Size</th><th class="numeric">Cartons packed</th><th class="numeric">Weight packed</th><th class="numeric">% tipped</th></tr></thead>
          <tbody>
            ${packoutRows || '<tr><td colspan="11">No packout carton details have been recorded for this run.</td></tr>'}
            ${packout.length ? `<tr class="total-row"><th colspan="8">Total packed</th><td class="numeric">${formatNumber(totals.cartons, 0)}</td><td class="numeric">${formatNumber(totals.packedKg)}</td><td class="numeric">${formatNumber(totals.packoutPercent)}%</td></tr>` : ''}
          </tbody>
        </table>
      </div>
    </section>
    <section class="report-section">
      <h2>Size Count Distribution</h2>
      <div class="report-table-wrap">
        <table class="report-table">
          <thead><tr><th>Size count</th><th class="numeric">Cartons</th><th class="numeric">Carton spread</th><th class="numeric">Weight</th><th class="numeric">Weight spread</th></tr></thead>
          <tbody>${sizeRows || '<tr><td colspan="5">No size-count distribution is available.</td></tr>'}</tbody>
        </table>
      </div>
    </section>
    <footer class="report-footer"><span>Report generated ${formatDateTime(reportGenerated)}</span><span>Run ${escapeHtml(header.runNumber)} · Season ${escapeHtml(header.season)}</span></footer>`;
}

async function loadReport() {
  const query = new URLSearchParams(window.location.search);
  const run = query.get('run');
  const season = query.get('season');
  if (!run || !season) {
    reportStatus.textContent = 'Run details missing';
    reportElement.innerHTML = '<p class="report-error">Open this page using a production run’s “Open report” link.</p>';
    return;
  }

  try {
    const response = await fetch(`/api/paltrack/production-run-packout?run=${encodeURIComponent(run)}&season=${encodeURIComponent(season)}`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load this production run report.');
    renderReport(data);
    reportStatus.textContent = `Run ${data.header.runNumber} · Season ${data.header.season}`;
    printButton.disabled = false;
  } catch (error) {
    reportStatus.textContent = 'Report unavailable';
    reportElement.innerHTML = `<p class="report-error">${escapeHtml(error.message || 'Unable to load this production run report.')}</p>`;
    console.error(`Packout report failed for run ${run}, season ${season}:`, error);
  }
}

printButton.addEventListener('click', () => window.print());
loadReport();
