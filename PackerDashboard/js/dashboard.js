const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const kgFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
let performanceData = null;
let dashboardLoadInProgress = false;
let orpheaPollInProgress = false;
let orpheaReadingsReady = false;
let orpheaLineStatus = {};
let orpheaAlerts = [];
const ORPHEA_LINES = [
  { id: 'greenline', name: 'Greenline' },
  { id: 'blueline1', name: 'Blueline 1' },
  { id: 'blueline2', name: 'Blueline 2' }
];
const ORPHEA_THRESHOLDS = {
  bestQualityDrop: 5,
  defectsIncrease: 5,
  bigCalibreIncrease: 10
};
const ORPHEA_SNAPSHOT_KEY = 'packhouse.orphea-alert-snapshots.v1';
const ORPHEA_ALERTS_KEY = 'packhouse.orphea-alerts.v1';

function formatCount(value) {
  const count = Number(value);
  return Number.isFinite(count) ? Math.round(count).toLocaleString() : '—';
}

function formatKg(value) {
  if (value == null || value === '') return '—';
  const amount = Number(value);
  return Number.isFinite(amount) ? `${kgFormat.format(amount)} kg` : '—';
}

function formatPercent(value) {
  if (value == null || value === '') return '—';
  const percentage = Number(value);
  return Number.isFinite(percentage) ? `${percentage.toFixed(1)}%` : '—';
}

function dateFromText(value) {
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatDate(value, options) {
  const date = dateFromText(value);
  return Number.isNaN(date.getTime())
    ? String(value || 'Unknown date')
    : date.toLocaleDateString(undefined, options);
}

function setDataStatus(message, state) {
  const status = document.getElementById('dataStatus');
  status.dataset.state = state;
  status.lastChild.textContent = message;
}

function createEmptyRow(bodyId, message, colspan) {
  const row = document.createElement('tr');
  const cell = document.createElement('td');
  cell.colSpan = colspan;
  cell.className = 'empty-cell';
  cell.textContent = message;
  row.appendChild(cell);
  document.getElementById(bodyId).replaceChildren(row);
}

function readStoredJSON(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch (error) {
    console.error(`Could not read ${key} from local storage:`, error);
    return fallback;
  }
}

function writeStoredJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(`Could not save ${key} to local storage:`, error);
    return false;
  }
}

function normalizeQualityLabel(value) {
  const label = String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');
  const match = label.match(/^Q?([1-5])\b/);
  return match ? `Q${match[1]}` : label;
}

function normalizeCalibreLabel(value) {
  return String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

function sumLabelPercentages(rows, acceptedLabels) {
  if (!Array.isArray(rows)) return null;
  let total = 0;
  rows.forEach(row => {
    const label = normalizeQualityLabel(row.label);
    const percentage = Number(row.percent);
    if (acceptedLabels.has(label) && Number.isFinite(percentage)) {
      total += percentage;
    }
  });
  return rows.length ? total : null;
}

function createOrpheaSnapshot(data) {
  const qualityRows = Array.isArray(data.quality) ? data.quality : [];
  const sizeRows = Array.isArray(data.size) ? data.size : [];
  const bestQualityShare = sumLabelPercentages(qualityRows, new Set(['Q1', 'Q2']));
  const defectShare = sumLabelPercentages(qualityRows, new Set(['Q5']));
  const bigCalibres = new Set(['4X', '1XXX', '1X', '1', '56', '64', '75', '88', '4A', 'AAA']);
  const bigCalibreShare = sumLabelPercentages(
    sizeRows.map(row => ({ ...row, label: normalizeCalibreLabel(row.label) })),
    bigCalibres
  );
  return {
    lot: String(data.summary?.lot ?? ''),
    bestQualityShare,
    defectShare,
    bigCalibreShare,
    capturedAt: Date.now()
  };
}

function formatPercentage(value) {
  return `${Number(value).toFixed(1)}%`;
}

function formatPercentagePoints(value) {
  return `${Number(value).toFixed(1)} percentage points`;
}

function addOrpheaAlert(line, type, title, detail) {
  const alert = {
    id: `${line.id}-${type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    line: line.name,
    type,
    title,
    detail,
    createdAt: new Date().toISOString()
  };
  orpheaAlerts.unshift(alert);
  orpheaAlerts = orpheaAlerts.slice(0, 40);
}

function compareOrpheaSnapshot(line, current, previous) {
  if (!previous || (current.lot && previous.lot && current.lot !== previous.lot)) {
    return { ...current };
  }
  const baseline = { ...previous, lot: current.lot || previous.lot, capturedAt: Date.now() };

  if (current.bestQualityShare != null) {
    if (baseline.bestQualityShare == null) {
      baseline.bestQualityShare = current.bestQualityShare;
    } else {
      const drop = baseline.bestQualityShare - current.bestQualityShare;
      if (drop >= ORPHEA_THRESHOLDS.bestQualityDrop) {
        addOrpheaAlert(
          line,
          'quality',
          `${line.name}: top-quality share dropped`,
          `Q1 + Q2 fell ${formatPercentagePoints(drop)} to ${formatPercentage(current.bestQualityShare)}${current.lot ? ` on lot ${current.lot}` : ''}.`
        );
        baseline.bestQualityShare = current.bestQualityShare;
      }
    }
  }

  if (current.defectShare != null) {
    if (baseline.defectShare == null) {
      baseline.defectShare = current.defectShare;
    } else {
      const increase = current.defectShare - baseline.defectShare;
      if (increase >= ORPHEA_THRESHOLDS.defectsIncrease) {
        addOrpheaAlert(
          line,
          'quality',
          `${line.name}: Q5 defects increased`,
          `Q5 rose ${formatPercentagePoints(increase)} to ${formatPercentage(current.defectShare)}${current.lot ? ` on lot ${current.lot}` : ''}.`
        );
        baseline.defectShare = current.defectShare;
      }
    }
  }

  if (current.bigCalibreShare != null) {
    if (baseline.bigCalibreShare == null) {
      baseline.bigCalibreShare = current.bigCalibreShare;
    } else {
      const increase = current.bigCalibreShare - baseline.bigCalibreShare;
      if (increase >= ORPHEA_THRESHOLDS.bigCalibreIncrease) {
        addOrpheaAlert(
          line,
          'size',
          `${line.name}: big-calibre fruit increased`,
          `Big calibre share rose ${formatPercentagePoints(increase)} to ${formatPercentage(current.bigCalibreShare)}${current.lot ? ` on lot ${current.lot}` : ''}.`
        );
        baseline.bigCalibreShare = current.bigCalibreShare;
      }
    }
  }
  return baseline;
}

function renderOrpheaAlerts() {
  const container = document.getElementById('orpheaAlertList');
  if (!orpheaAlerts.length) {
    container.innerHTML = '<p class="orphea-alert-empty">No quality or fruit-size changes have crossed the alert thresholds.</p>';
    return;
  }

  container.replaceChildren();
  orpheaAlerts.forEach(alert => {
    const item = document.createElement('article');
    item.className = 'orphea-alert';
    const icon = document.createElement('span');
    icon.className = `orphea-alert-icon ${alert.type}`;
    icon.textContent = alert.type === 'quality' ? '!' : '↗';
    const copy = document.createElement('div');
    copy.className = 'orphea-alert-copy';
    const title = document.createElement('b');
    title.textContent = alert.title;
    const detail = document.createElement('p');
    detail.textContent = alert.detail;
    const time = document.createElement('time');
    time.dateTime = alert.createdAt;
    const timestamp = new Date(alert.createdAt);
    time.textContent = Number.isNaN(timestamp.getTime())
      ? ''
      : timestamp.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
    copy.append(title, detail, time);
    item.append(icon, copy);
    container.appendChild(item);
  });
}

function updateOrpheaAlertStatus() {
  const successes = Object.values(orpheaLineStatus).filter(status => status.ok).length;
  const failures = ORPHEA_LINES.length - successes;
  const status = document.getElementById('orpheaAlertStatus');

  if (!orpheaReadingsReady) {
    status.textContent = 'Waiting for Orphea readings…';
  } else if (successes === 0) {
    status.textContent = 'Orphea readings are unavailable; trend alerts will resume when a line reconnects.';
  } else if (failures > 0) {
    const unavailableLines = ORPHEA_LINES
      .filter(line => !orpheaLineStatus[line.id]?.ok)
      .map(line => line.name);
    status.textContent = `Monitoring ${successes} of ${ORPHEA_LINES.length} lines · unavailable: ${unavailableLines.join(', ')}.`;
  } else {
    status.textContent = `Monitoring all ${successes} lines · last check ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
  }
}

async function loadOrpheaAlerts() {
  if (orpheaPollInProgress) return;
  orpheaPollInProgress = true;
  const snapshots = readStoredJSON(ORPHEA_SNAPSHOT_KEY, {});
  const alertHistory = readStoredJSON(ORPHEA_ALERTS_KEY, []);
  const previousSnapshots = snapshots && typeof snapshots === 'object' && !Array.isArray(snapshots)
    ? snapshots
    : {};
  orpheaAlerts = Array.isArray(alertHistory) ? alertHistory : [];
  orpheaLineStatus = {};

  await Promise.all(ORPHEA_LINES.map(async line => {
    try {
      const response = await fetch(`/api/cupfill?line=${encodeURIComponent(line.id)}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Could not read ${line.name}.`);
      if (!Array.isArray(data.quality) || !Array.isArray(data.size)) {
        throw new Error(`${line.name} returned incomplete quality or calibre data.`);
      }
      if (!data.summary || data.summary.lot == null) {
        orpheaLineStatus[line.id] = { ok: true };
        return true;
      }

      const current = createOrpheaSnapshot(data);
      const previous = previousSnapshots[line.id];
      previousSnapshots[line.id] = compareOrpheaSnapshot(line, current, previous);
      orpheaLineStatus[line.id] = { ok: true };
      return true;
    } catch (error) {
      console.warn(`Orphea trend check failed for ${line.name}:`, error);
      orpheaLineStatus[line.id] = { ok: false, message: error.message };
      return false;
    }
  }));

  const savedSnapshots = writeStoredJSON(ORPHEA_SNAPSHOT_KEY, previousSnapshots);
  const savedAlerts = writeStoredJSON(ORPHEA_ALERTS_KEY, orpheaAlerts);
  orpheaReadingsReady = true;
  renderOrpheaAlerts();
  updateOrpheaAlertStatus();

  if (!savedSnapshots || !savedAlerts) {
    document.getElementById('orpheaAlertStatus').textContent += ' This browser could not save alert history; comparisons may restart after closing the page.';
  }

  orpheaPollInProgress = false;
}

function clearOrpheaAlerts() {
  orpheaAlerts = [];
  const saved = writeStoredJSON(ORPHEA_ALERTS_KEY, orpheaAlerts);
  renderOrpheaAlerts();
  if (!saved) {
    document.getElementById('orpheaAlertStatus').textContent =
      'Alerts were cleared for this page, but this browser could not save the cleared state.';
  }
}

function renderOutputChart() {
  if (!performanceData) return;

  const period = Number(document.getElementById('outputRange').value);
  const daily = performanceData.daily
    .slice()
    .sort((left, right) => left.date.localeCompare(right.date))
    .slice(-period);
  const chart = document.getElementById('outputChart');
  const axis = document.getElementById('chartYAxis');
  const maxValue = daily.reduce((maximum, day) => Math.max(maximum, Number(day.cartons) || 0), 0);
  const axisStep = maxValue > 0 ? Math.pow(10, Math.floor(Math.log10(maxValue / 4))) : 1;
  const axisMaximum = maxValue > 0 ? Math.ceil(maxValue / axisStep) * axisStep : 4;

  axis.replaceChildren();
  for (let tick = 4; tick >= 0; tick -= 1) {
    const label = document.createElement('span');
    label.textContent = numberFormat.format(axisMaximum * tick / 4);
    axis.appendChild(label);
  }

  chart.replaceChildren();
  daily.forEach(day => {
    const cartons = Math.max(0, Number(day.cartons) || 0);
    const item = document.createElement('div');
    item.className = `bar-item${day.date === performanceData.to ? ' current' : ''}`;
    item.title = `${formatDate(day.date, { weekday: 'long', day: 'numeric', month: 'short' })}: ${formatCount(cartons)} cartons`;
    item.setAttribute('aria-label', item.title);

    const track = document.createElement('div');
    track.className = 'bar-track';
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.style.height = `${axisMaximum > 0 ? Math.max(0, cartons / axisMaximum * 100) : 0}%`;
    track.appendChild(bar);

    const dateLabel = document.createElement('span');
    dateLabel.textContent = period === 7
      ? formatDate(day.date, { weekday: 'short' })
      : dateFromText(day.date).getDate();
    item.append(track, dateLabel);
    chart.appendChild(item);
  });

  const totalCartons = daily.reduce((total, day) => total + (Number(day.cartons) || 0), 0);
  document.getElementById('chartCaption').textContent =
    `${formatCount(totalCartons)} cartons over ${daily.length} day${daily.length === 1 ? '' : 's'} · ${daily.length ? formatDate(daily[0].date, { day: 'numeric', month: 'short' }) : '—'} to ${daily.length ? formatDate(daily[daily.length - 1].date, { day: 'numeric', month: 'short' }) : '—'}`;
}

function renderRecentProduction() {
  const activityList = document.getElementById('activityList');
  const activeDays = performanceData.daily
    .filter(day => Number(day.cartons) > 0 || Number(day.packedKg) > 0)
    .sort((left, right) => right.date.localeCompare(left.date))
    .slice(0, 5);

  if (!activeDays.length) {
    activityList.innerHTML = '<p class="muted">No packing output was recorded in this period.</p>';
    return;
  }

  activityList.replaceChildren();
  activeDays.forEach(day => {
    const activity = document.createElement('div');
    activity.className = 'activity';
    const icon = document.createElement('span');
    icon.className = 'activity-dot';
    icon.textContent = '↗';

    const details = document.createElement('div');
    const title = document.createElement('b');
    title.textContent = `${formatCount(day.cartons)} cartons packed`;
    const subtitle = document.createElement('p');
    subtitle.textContent = `${formatKg(day.packedKg)} recorded`;
    const date = document.createElement('time');
    date.dateTime = day.date;
    date.textContent = formatDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' });
    details.append(title, subtitle, date);
    activity.append(icon, details);
    activityList.appendChild(activity);
  });
}

function renderPackerOutput() {
  const packers = performanceData.packers
    .slice()
    .sort((left, right) => Number(right.cartons || 0) - Number(left.cartons || 0));
  document.getElementById('packerCount').textContent =
    `${packers.length} packer${packers.length === 1 ? '' : 's'}`;

  if (!packers.length) {
    createEmptyRow('packerOutputRows', 'No packer transactions were recorded in this period.', 3);
    return;
  }

  const rows = packers.slice(0, 10).map(packer => {
    const row = document.createElement('tr');
    const identity = document.createElement('td');
    const name = document.createElement('b');
    name.textContent = packer.packerName || 'Unknown packer';
    const id = document.createElement('span');
    id.className = 'muted';
    id.textContent = packer.packerId || '';
    identity.append(name, id);

    const cartons = document.createElement('td');
    cartons.textContent = formatCount(packer.cartons);
    const weight = document.createElement('td');
    weight.textContent = formatKg(packer.packedKg);
    row.append(identity, cartons, weight);
    return row;
  });
  document.getElementById('packerOutputRows').replaceChildren(...rows);
}

function renderEfficiencyRows() {
  const days = performanceData.daily.slice().sort((left, right) => right.date.localeCompare(left.date));
  if (!days.length) {
    createEmptyRow('dailyEfficiencyRows', 'No daily production data is available for this period.', 5);
    return;
  }

  const rows = days.map(day => {
    const row = document.createElement('tr');
    const values = [
      formatDate(day.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
      formatCount(day.cartons),
      formatKg(day.packedKg),
      formatKg(day.orpheaKg)
    ];
    values.forEach(value => {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.appendChild(cell);
    });

    const efficiencyCell = document.createElement('td');
    const efficiency = document.createElement('span');
    efficiency.className = 'efficiency-value';
    efficiency.textContent = day.efficiency == null ? '—' : formatPercent(day.efficiency);
    efficiencyCell.appendChild(efficiency);
    row.appendChild(efficiencyCell);
    return row;
  });
  document.getElementById('dailyEfficiencyRows').replaceChildren(...rows);
}

function renderAlerts() {
  const alerts = [];
  const today = performanceData.daily.find(day => day.date === performanceData.to);
  const orpheaDataComplete = !performanceData.orpheaUnavailableLines?.length;

  if (orpheaDataComplete && today && Number(today.cartons) === 0 && Number(today.orpheaKg) > 0) {
    alerts.push({ tone: 'orange', icon: '!', title: 'No carton output recorded today', detail: 'Orphea production is present; confirm today’s packing transactions have reached Paltrack.' });
  }
  if (orpheaDataComplete && today && Number(today.cartons) > 0 && Number(today.orpheaKg) === 0) {
    alerts.push({ tone: 'blue', icon: 'i', title: 'No Orphea production logged today', detail: 'Carton output is present; the daily efficiency figure will be incomplete until production is recorded.' });
  }

  const container = document.getElementById('dashboardAlerts');
  const badge = document.getElementById('alertCount');
  badge.textContent = String(alerts.length);
  badge.classList.toggle('has-alerts', alerts.length > 0);
  if (!alerts.length) {
    container.innerHTML = '<p class="muted">No production data checks need attention today.</p>';
    return;
  }

  container.replaceChildren();
  alerts.forEach(alert => {
    const item = document.createElement('div');
    item.className = 'alert-item';
    const icon = document.createElement('span');
    icon.className = `alert-icon ${alert.tone}`;
    icon.textContent = alert.icon;
    const details = document.createElement('div');
    const title = document.createElement('b');
    title.textContent = alert.title;
    const description = document.createElement('p');
    description.textContent = alert.detail;
    details.append(title, description);
    item.append(icon, details);
    container.appendChild(item);
  });
}

function renderDashboard() {
  const totals = performanceData.totals;
  document.getElementById('todayOutput').textContent = formatCount(
    performanceData.daily.find(day => day.date === performanceData.to)?.cartons ?? 0
  );
  document.getElementById('performanceCartons').textContent = formatCount(totals.cartons);
  document.getElementById('performancePackedKg').textContent = formatKg(totals.packedKg);
  document.getElementById('performanceOrpheaKg').textContent = formatKg(totals.orpheaKg);
  const unavailableLines = Array.isArray(performanceData.orpheaUnavailableLines)
    ? performanceData.orpheaUnavailableLines
    : [];
  const unavailableLineNames = unavailableLines.map(line =>
    ORPHEA_LINES.find(item => item.id === line)?.name || line
  );
  document.getElementById('orpheaKgCoverage').textContent = unavailableLines.length
    ? `Partial total · excludes ${unavailableLineNames.join(', ')}`
    : 'All Orphea lines';
  document.getElementById('productionEfficiency').textContent = formatPercent(totals.efficiency);
  document.getElementById('performanceRange').textContent = `${performanceData.from} – ${performanceData.to}`;
  renderOutputChart();
  renderRecentProduction();
  renderPackerOutput();
  renderEfficiencyRows();
  renderAlerts();
}

async function loadPackerPerformance() {
  if (dashboardLoadInProgress) return;
  dashboardLoadInProgress = true;
  const refreshButton = document.getElementById('refreshDashboard');
  refreshButton.disabled = true;
  setDataStatus('Loading production data', 'loading');

  try {
    const response = await fetch('/api/packer-dashboard/performance', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load production totals.');
    if (!data.totals || !Array.isArray(data.daily) || !Array.isArray(data.packers) ||
        !data.from || !data.to) {
      throw new Error('The production service returned an incomplete response.');
    }
    performanceData = data;
    renderDashboard();
    const updatedAt = data.fetchedAt ? new Date(data.fetchedAt) : new Date();
    const unavailableLines = Array.isArray(data.orpheaUnavailableLines)
      ? data.orpheaUnavailableLines
      : [];
    const unavailableLineNames = unavailableLines.map(line =>
      ORPHEA_LINES.find(item => item.id === line)?.name || line
    );
    const message = unavailableLines.length
      ? `Paltrack updated; Orphea unavailable: ${unavailableLineNames.join(', ')}`
      : `Updated ${updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    setDataStatus(message, unavailableLines.length ? 'warning' : 'ready');
  } catch (error) {
    console.error('Packer dashboard production data failed:', error);
    performanceData = null;
    document.getElementById('chartCaption').textContent = `Production data unavailable: ${error.message}`;
    document.getElementById('activityList').textContent = 'Production activity could not be loaded.';
    document.getElementById('packerCount').textContent = 'Unavailable';
    createEmptyRow('packerOutputRows', 'Packer totals could not be loaded. Try refreshing.', 3);
    createEmptyRow('dailyEfficiencyRows', 'Production totals could not be loaded. Try refreshing.', 5);
    document.getElementById('dashboardAlerts').textContent = 'Data checks are unavailable until production data loads.';
    document.getElementById('alertCount').textContent = '—';
    document.getElementById('alertCount').classList.remove('has-alerts');
    document.getElementById('todayOutput').textContent = '—';
    document.getElementById('performanceCartons').textContent = '—';
    document.getElementById('performancePackedKg').textContent = '—';
    document.getElementById('performanceOrpheaKg').textContent = '—';
    document.getElementById('orpheaKgCoverage').textContent = 'Unavailable';
    document.getElementById('productionEfficiency').textContent = '—';
    document.getElementById('performanceRange').textContent = 'Unavailable';
    document.getElementById('outputChart').replaceChildren();
    document.getElementById('chartYAxis').replaceChildren();
    setDataStatus('Production data unavailable', 'error');
  } finally {
    refreshButton.disabled = false;
    dashboardLoadInProgress = false;
  }
}

function setDashboardDate() {
  document.getElementById('dashboardDate').textContent = new Date()
    .toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .toUpperCase();
}

function initializeMobileNavigation() {
  const sidebar = document.getElementById('dashboardSidebar');
  const toggle = document.getElementById('dashboardMenuToggle');
  const backdrop = document.getElementById('sidebarBackdrop');
  const closeMenu = () => {
    sidebar.classList.remove('open');
    backdrop.classList.remove('visible');
    toggle.setAttribute('aria-expanded', 'false');
  };
  toggle.addEventListener('click', () => {
    const isOpen = sidebar.classList.toggle('open');
    backdrop.classList.toggle('visible', isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
  });
  backdrop.addEventListener('click', closeMenu);
  sidebar.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
}

document.getElementById('outputRange').addEventListener('change', renderOutputChart);
document.getElementById('refreshDashboard').addEventListener('click', () => {
  loadPackerPerformance();
  loadOrpheaAlerts();
});
document.getElementById('clearOrpheaAlerts').addEventListener('click', clearOrpheaAlerts);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && document.getElementById('dashboardSidebar').classList.contains('open')) {
    document.getElementById('dashboardSidebar').classList.remove('open');
    document.getElementById('sidebarBackdrop').classList.remove('visible');
    document.getElementById('dashboardMenuToggle').setAttribute('aria-expanded', 'false');
  }
});
initializeMobileNavigation();
setDashboardDate();
loadPackerPerformance();
loadOrpheaAlerts();
window.setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  loadPackerPerformance();
  loadOrpheaAlerts();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    loadPackerPerformance();
    loadOrpheaAlerts();
  }
});
