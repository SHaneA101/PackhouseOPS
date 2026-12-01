const authUserScript = document.createElement('script');
authUserScript.src = 'js/auth-user.js';
document.head.append(authUserScript);
let paltrackRuns = [];

const esc = value => String(value ?? '—').replace(/[&<>"']/g, character => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character]));

const formatDate = value => {
  if (!value) return '—';
  const datePart = String(value).slice(0, 10);
  const match = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const [, year, month, day] = match;
    return new Date(Number(year), Number(month) - 1, Number(day)).toLocaleDateString();
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? esc(value) : parsed.toLocaleDateString();
};

const formatNumber = value => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 1 });

function renderPaltrackRuns() {
  const query = document.getElementById('runSearch').value.trim().toLowerCase();
  const rows = paltrackRuns.filter(run => [
    run.runNumber,
    run.season,
    run.startDate,
    run.commodity,
    run.variety,
    run.grade,
    run.packLine,
    run.status,
  ].some(value => String(value ?? '').toLowerCase().includes(query)));
  const target = document.getElementById('bulkRunsTable');

  if (!rows.length) {
    target.innerHTML = `<tr><td colspan="11">${paltrackRuns.length ? 'No Paltrack runs match your search.' : 'No Paltrack production runs were recorded in the last 60 days.'}</td></tr>`;
    return;
  }

  target.innerHTML = rows.map(run => {
    const status = String(run.status || 'unknown').toLowerCase();
    const reportUrl = `packout-report.html?run=${encodeURIComponent(run.runNumber)}&season=${encodeURIComponent(run.season)}`;
    return `<tr>
      <td><span class="run-id">${esc(run.runNumber)} · ${esc(run.season)}</span></td>
      <td>${formatDate(run.startDate)} ${esc(run.startTime)}</td>
      <td><b>${esc(run.commodity)}</b></td>
      <td>${esc(run.variety)} / ${esc(run.grade)}</td>
      <td>${esc(run.packLine)}</td>
      <td>${formatNumber(run.binsTipped)}</td>
      <td>${formatNumber(run.actualCartons)}</td>
      <td>${formatNumber(run.actualPallets)}</td>
      <td>${formatNumber(run.packedKg)} kg</td>
      <td><span class="badge ${esc(status)}">● ${esc(status[0].toUpperCase() + status.slice(1))}</span></td>
      <td><a class="button secondary packout-open" href="${esc(reportUrl)}" target="_blank" rel="noopener" aria-label="Open packout report for run ${esc(run.runNumber)}, season ${esc(run.season)}">Open report</a></td>
    </tr>`;
  }).join('');
}

async function loadPaltrackRuns() {
  const target = document.getElementById('bulkRunsTable');
  const updated = document.getElementById('bulkRunsUpdated');

  try {
    const response = await fetch('/api/paltrack/production-runs', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load Paltrack production runs.');
    if (!Array.isArray(data.runs)) throw new Error('Paltrack returned incomplete production-run data.');

    paltrackRuns = data.runs;
    renderPaltrackRuns();
    updated.textContent = `${paltrackRuns.length} runs · last 60 days · updated ${new Date(data.fetchedAt).toLocaleTimeString()}`;
  } catch (error) {
    paltrackRuns = [];
    target.innerHTML = '<tr><td colspan="11">Paltrack production runs are unavailable. Check the server connection and try again.</td></tr>';
    updated.textContent = 'Paltrack unavailable';
    console.error('Paltrack production-runs request failed:', error);
  }
}

function ensureHistoryPanel() {
  let panel = document.getElementById('lotHistoryPanel');
  if (panel) return panel;

  panel = document.createElement('section');
  panel.id = 'lotHistoryPanel';
  panel.className = 'panel lot-history';
  panel.innerHTML = '<div class="panel-heading"><div><h2>Orphea production runs</h2><p>Completed lot runs. Compare with Paltrack by date and fruit; the run identifiers are source-specific.</p></div><select id="historyLine" aria-label="Select Orphea line"><option value="greenline">Greenline</option><option value="blueline1">Blueline 1</option><option value="blueline2">Blueline 2</option></select></div><div class="table-scroll"><table class="large-table"><thead><tr><th>Started</th><th>Lot</th><th>Orphea run ID</th><th>Grower</th><th>Orchard</th><th>Bins</th><th>Weight</th></tr></thead><tbody id="lotHistoryTable"><tr><td colspan="7">Loading Orphea lot history…</td></tr></tbody></table></div>';
  document.querySelector('.main-content > .panel').after(panel);
  return panel;
}

async function loadLotHistory() {
  ensureHistoryPanel();
  const line = document.getElementById('historyLine').value;
  const target = document.getElementById('lotHistoryTable');

  try {
    const response = await fetch(`/api/orphea/history?line=${encodeURIComponent(line)}`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load Orphea lot history.');
    const lots = Array.isArray(data.lots) ? data.lots : [];

    target.innerHTML = lots.map(lot => `<tr>
      <td>${formatDate(lot.started)}</td>
      <td><b>${esc(lot.lot)}</b></td>
      <td>${esc(lot.run_id)}</td>
      <td>${esc(lot.grower)}</td>
      <td>${esc(lot.orchard)}</td>
      <td>${formatNumber(lot.bins)}</td>
      <td>${formatNumber(lot.weight)} kg</td>
    </tr>`).join('') || '<tr><td colspan="7">No Orphea lot history returned.</td></tr>';
  } catch (error) {
    target.innerHTML = '<tr><td colspan="7">Orphea lot history is unavailable. Check the server connection and try again.</td></tr>';
    console.error(`Orphea history request failed for ${line}:`, error);
  }
}

ensureHistoryPanel();
document.getElementById('runSearch').addEventListener('input', renderPaltrackRuns);
document.getElementById('historyLine').addEventListener('change', loadLotHistory);
loadPaltrackRuns();
loadLotHistory();

window.setInterval(() => {
  if (document.visibilityState === 'visible') {
    loadPaltrackRuns();
    loadLotHistory();
  }
}, 60000);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    loadPaltrackRuns();
    loadLotHistory();
  }
});
