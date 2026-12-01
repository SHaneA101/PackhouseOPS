const reportDateInput = document.getElementById('dailyReportDate');
const generateReportButton = document.getElementById('generateDailyReport');
const reportStatus = document.getElementById('dailyReportStatus');
const reportResult = document.getElementById('dailyReportResult');
const recentReportsElement = document.getElementById('recentReports');
const recentReportsKey = 'packhouse.fruit-intelligence.recent-daily-reports.v1';

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatNumber(value, digits = 1) {
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString(undefined, { maximumFractionDigits: digits })
    : '—';
}

function formatDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function readRecentReports() {
  try {
    const reports = JSON.parse(localStorage.getItem(recentReportsKey) || '[]');
    return Array.isArray(reports) ? reports : [];
  } catch (error) {
    console.error('Could not read recent report history:', error);
    return [];
  }
}

function renderRecentReports() {
  const reports = readRecentReports();
  if (!reports.length) {
    recentReportsElement.innerHTML = '<p class="muted">No reports generated yet.</p>';
    return;
  }
  recentReportsElement.replaceChildren(...reports.map(report => {
    const item = document.createElement('div');
    item.className = 'recent-report-item';
    const label = document.createElement('span');
    label.textContent = `Daily production · ${formatDate(report.date)}`;
    const generated = document.createElement('small');
    generated.className = 'muted';
    generated.textContent = `Generated ${new Date(report.generatedAt).toLocaleString()}`;
    const openButton = document.createElement('button');
    openButton.className = 'button secondary';
    openButton.type = 'button';
    openButton.textContent = 'Open';
    openButton.addEventListener('click', () => {
      reportDateInput.value = report.date;
      generateDailyReport();
    });
    item.append(label, generated, openButton);
    return item;
  }));
}

function saveRecentReport(date) {
  const reports = readRecentReports().filter(report => report.date !== date);
  reports.unshift({ date, generatedAt: new Date().toISOString() });
  try {
    localStorage.setItem(recentReportsKey, JSON.stringify(reports.slice(0, 10)));
  } catch (error) {
    console.error('Could not save recent report history:', error);
  }
  renderRecentReports();
}

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function downloadReportCsv(data) {
  const lines = [
    ['Daily production report', data.from],
    [],
    ['Metric', 'Value'],
    ['Paltrack cartons', data.totals.cartons],
    ['Paltrack packed kg', data.totals.packedKg],
    ['Orphea produced kg', data.totals.orpheaKg ?? 'Unavailable'],
    ['Packing efficiency', data.totals.efficiency == null ? 'Unavailable' : `${data.totals.efficiency.toFixed(1)}%`],
    [],
    ['Orphea line', 'Produced kg', 'Status'],
    ...data.orpheaLines.map(line => [
      line.name,
      line.available ? line.producedKg : 'Unavailable',
      line.available ? 'Available' : 'Unavailable'
    ]),
    [],
    ['Packer ID', 'Packer name', 'Cartons', 'Packed kg'],
    ...data.packers.map(packer => [packer.packerId, packer.packerName, packer.cartons, packer.packedKg])
  ];
  const csv = lines.map(row => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `daily-production-${data.from}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function renderDailyReport(data) {
  const unavailable = Array.isArray(data.orpheaUnavailableLines) ? data.orpheaUnavailableLines : [];
  const lineNames = { greenline: 'Greenline', blueline1: 'Blueline 1', blueline2: 'Blueline 2' };
  const dailyRows = data.daily.filter(day => day.date === data.from);
  const orpheaLines = Object.keys(lineNames).map(id => {
    const lineData = data.orpheaByLine?.[id];
    return {
      id,
      name: lineNames[id],
      available: !unavailable.includes(id),
      producedKg: lineData?.producedKg ?? null
    };
  });
  const day = dailyRows[0] || {};
  const summary = `
    <div><span>Paltrack cartons</span><strong>${formatNumber(day.cartons, 0)}</strong></div>
    <div><span>Paltrack packed weight</span><strong>${formatNumber(day.packedKg)} kg</strong></div>
    <div><span>Orphea produced weight</span><strong>${data.totals.orpheaKg == null ? 'Unavailable' : `${formatNumber(data.totals.orpheaKg)} kg`}</strong></div>
    <div><span>Packed / produced efficiency</span><strong>${day.efficiency == null ? 'Unavailable' : `${formatNumber(day.efficiency)}%`}</strong></div>`;

  const lineTable = orpheaLines.map(line =>
    `<tr><td>${line.name}</td><td>${line.available ? `${formatNumber(line.producedKg)} kg` : 'Unavailable'}</td><td>${line.available ? 'Connected' : 'Unavailable'}</td></tr>`
  ).join('');
  const packerRows = data.packers.map(packer =>
    `<tr><td>${escapeHtml(packer.packerName || 'Unknown')}</td><td>${escapeHtml(packer.packerId || '—')}</td><td>${formatNumber(packer.cartons, 0)}</td><td>${formatNumber(packer.packedKg)} kg</td></tr>`
  ).join('');
  reportResult.hidden = false;
  reportResult.innerHTML = `
    <div class="panel-heading">
      <div><h2>Daily Production Report</h2><p>${formatDate(data.from)} · ${data.from} to ${data.to}</p></div>
      <div class="daily-report-actions"><button id="downloadDailyReport" class="button secondary" type="button">Download CSV</button><button id="printDailyReport" class="button secondary" type="button">Print report</button></div>
    </div>
    <p class="muted">Source: Paltrack sw_transactions and Orphea Lotapport. ${unavailable.length ? `Orphea totals exclude unavailable line(s): ${unavailable.map(line => lineNames[line] || line).join(', ')}.` : 'All Orphea lines reported.'}</p>
    <div class="daily-report-summary">${summary}</div>
    <h3>Orphea production by line</h3>
    <div class="table-scroll"><table class="large-table"><thead><tr><th>Line</th><th>Produced weight</th><th>Status</th></tr></thead><tbody>${lineTable}</tbody></table></div>
    <h3>Paltrack output by packer</h3>
    <div class="table-scroll"><table class="large-table"><thead><tr><th>Packer</th><th>ID</th><th>Cartons</th><th>Packed weight</th></tr></thead><tbody>${packerRows || '<tr><td colspan="4">No Paltrack packer output recorded for this date.</td></tr>'}</tbody></table></div>`;
  document.getElementById('downloadDailyReport').addEventListener('click', () => downloadReportCsv(data));
  document.getElementById('printDailyReport').addEventListener('click', () => window.print());
}

async function generateDailyReport() {
  const date = reportDateInput.value;
  if (!date) {
    reportStatus.textContent = 'Select a production date first.';
    reportDateInput.focus();
    return;
  }

  generateReportButton.disabled = true;
  reportStatus.textContent = `Generating report for ${date}…`;
  try {
    const response = await fetch(`/api/packer-dashboard/performance?date=${encodeURIComponent(date)}`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not generate the daily report.');
    if (!data.totals || !Array.isArray(data.daily) || !Array.isArray(data.packers)) {
      throw new Error('Production service returned incomplete report data.');
    }
    if (!data.daily.some(day => day.date === date)) {
      data.daily.push({ date, cartons: 0, packedKg: 0, orpheaKg: 0, efficiency: null });
    }
    renderDailyReport(data);
    saveRecentReport(date);
    reportStatus.textContent = `Report generated for ${formatDate(date)}.`;
    reportResult.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    console.error('Daily production report failed:', error);
    reportStatus.textContent = `Could not generate report: ${error.message}`;
  } finally {
    generateReportButton.disabled = false;
  }
}

reportDateInput.value = localDateKey(new Date());
generateReportButton.addEventListener('click', generateDailyReport);
renderRecentReports();
