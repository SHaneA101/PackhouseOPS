const packerSearch = document.getElementById('packerSearch');
const packersTable = document.getElementById('packersTable');
const activePackerCount = document.getElementById('activePackerCount');
const packerRosterStatus = document.getElementById('packerRosterStatus');
let activePackers = [];
let pieceworkRows = [];
let packerRosterLoadInProgress = false;

const key = value => String(value ?? '').toLowerCase().replace(/[\s_/-]+/g, '');
const num = value => {
  const parsed = Number(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
};

function renderPackers() {
  const query = packerSearch.value.trim().toLowerCase();
  const rows = activePackers.filter(packer => [
    packer.packerId,
    packer.packerName,
    packer.employeeNumber,
    packer.packTeam,
    packer.packerGroup,
    packer.shift
  ].some(value => String(value ?? '').toLowerCase().includes(query)));

  if (!rows.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 6;
    cell.textContent = activePackers.length ? 'No active packers match your search.' : 'No active packers found in Paltrack.';
    row.appendChild(cell);
    packersTable.replaceChildren(row);
    return;
  }

  packersTable.replaceChildren(...rows.map(packer => {
    const row = document.createElement('tr');
    const nameCell = document.createElement('td');
    const identity = document.createElement('div');
    identity.style.display = 'flex';
    identity.style.alignItems = 'center';
    identity.style.gap = '9px';
    const avatar = document.createElement('span');
    avatar.className = 'avatar';
    avatar.textContent = String(packer.packerName || packer.packerId || '?').trim().slice(0, 2).toUpperCase();
    const name = document.createElement('b');
    name.textContent = packer.packerName || 'Unnamed packer';
    const id = document.createElement('span');
    id.className = 'muted';
    id.textContent = packer.packerId || '';
    identity.append(avatar, name);
    nameCell.append(identity, id);

    const employeeCell = document.createElement('td');
    employeeCell.textContent = packer.employeeNumber || '—';
    const teamCell = document.createElement('td');
    teamCell.textContent = packer.packTeam || '—';
    const groupCell = document.createElement('td');
    groupCell.textContent = packer.packerGroup || '—';
    const shiftCell = document.createElement('td');
    shiftCell.textContent = packer.shift || '—';
    const statusCell = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = 'badge active';
    badge.textContent = '● Active';
    statusCell.appendChild(badge);
    row.append(nameCell, employeeCell, teamCell, groupCell, shiftCell, statusCell);
    return row;
  }));
}

async function loadActivePackers() {
  if (packerRosterLoadInProgress) return;
  packerRosterLoadInProgress = true;
  packerRosterStatus.textContent = 'Loading active packers…';
  try {
    const response = await fetch('/api/paltrack/packers', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load active packers.');
    if (!Array.isArray(data.packers)) throw new Error('Paltrack returned an invalid packer roster.');
    activePackers = data.packers;
    activePackerCount.textContent = activePackers.length.toLocaleString();
    packerRosterStatus.textContent = `${activePackers.length.toLocaleString()} active packers · Paltrack`;
    renderPackers();
  } catch (error) {
    console.error('Active Paltrack packer roster failed:', error);
    activePackerCount.textContent = '—';
    packerRosterStatus.textContent = `Packer roster unavailable: ${error.message}`;
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 6;
    cell.textContent = 'Could not load active packers. Try refreshing the page.';
    row.appendChild(cell);
    packersTable.replaceChildren(row);
  } finally {
    packerRosterLoadInProgress = false;
  }
}

packerSearch.addEventListener('input', renderPackers);
loadActivePackers();
window.setInterval(() => {
  if (document.visibilityState === 'visible') loadActivePackers();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') loadActivePackers();
});

const authUserScript = document.createElement('script');
authUserScript.src = 'js/auth-user.js';
document.head.append(authUserScript);

function installReportUpload() {
  const panel = document.createElement('section');
  panel.id = 'performanceImport';
  panel.className = 'panel performance-import';
  panel.innerHTML = '<div class="panel-heading"><div><h2>Packer performance report</h2><p>Upload the daily piecework export to analyse performance locally.</p></div><span id="uploadState" class="badge complete">No report loaded</span></div><div class="import-controls"><label class="button primary upload-label">＋ Upload Excel / CSV<input id="pieceworkFile" type="file" accept=".csv,.xlsx,.xls,text/csv" hidden></label><select id="performancePeriod"><option value="all">All uploaded data</option><option value="day">Per day</option><option value="week">Per week</option><option value="month">Per month</option></select><input id="performanceDate" type="date"><span id="performanceTotals" class="muted">Upload a report to begin.</span></div><div class="table-scroll"><table class="large-table"><thead><tr><th>Rank</th><th>Packer</th><th>Employee no.</th><th>Line</th><th>Date range</th><th>Cartons</th><th>Piecework</th><th>% of total</th></tr></thead><tbody id="pieceworkTable"><tr><td colspan="8">No report uploaded yet.</td></tr></tbody></table></div>';
  document.querySelector('.main-content > .panel').before(panel);
  if (window.location.hash === '#performanceImport') panel.scrollIntoView();
  document.getElementById('pieceworkFile').addEventListener('change', event => readPieceworkFile(event.target.files[0]));
  document.getElementById('performancePeriod').addEventListener('change', renderPiecework);
  document.getElementById('performanceDate').addEventListener('change', renderPiecework);
}

function dateValue(value) {
  if (value instanceof Date) return value;
  const text = String(value ?? '').trim();
  if (!text) return null;
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.valueOf())) return parsed;
  if (window.XLSX?.SSF) {
    const code = Number(value);
    if (Number.isFinite(code)) {
      const parts = XLSX.SSF.parse_date_code(code);
      return new Date(parts.y, parts.m - 1, parts.d);
    }
  }
  return null;
}

function periodMatch(date, period, reference) {
  if (!date || !reference || period === 'all') return true;
  const actual = new Date(date);
  const selected = new Date(reference);
  if (period === 'day') return actual.toDateString() === selected.toDateString();
  if (period === 'month') {
    return actual.getFullYear() === selected.getFullYear() && actual.getMonth() === selected.getMonth();
  }
  const start = new Date(selected);
  start.setDate(selected.getDate() - ((selected.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(start.getDate() + 7);
  return actual >= start && actual < end;
}

function renderPiecework() {
  const period = document.getElementById('performancePeriod').value;
  const reference = dateValue(document.getElementById('performanceDate').value);
  const filtered = pieceworkRows.filter(row => periodMatch(row.date, period, reference));
  const groups = {};
  filtered.forEach(row => {
    const id = row.packerId || row.packerName || 'Unknown';
    groups[id] ??= {
      name: row.packerName || id,
      id: row.packerId || '—',
      employee: row.employee || '—',
      lines: new Set(),
      from: row.date,
      to: row.date,
      cartons: 0,
      piecework: 0
    };
    const group = groups[id];
    if (row.line) group.lines.add(row.line);
    group.cartons += row.cartons;
    group.piecework += row.piecework;
    if (row.date && (!group.from || row.date < group.from)) group.from = row.date;
    if (row.date && (!group.to || row.date > group.to)) group.to = row.date;
  });

  const rows = Object.values(groups).sort((left, right) => right.cartons - left.cartons);
  const total = rows.reduce((sum, row) => sum + row.cartons, 0);
  document.getElementById('pieceworkTable').innerHTML = rows.map((row, index) =>
    `<tr><td><b>#${index + 1}</b></td><td><b>${row.name}</b><span class="muted">${row.id}</span></td><td>${row.employee}</td><td>${[...row.lines].join(', ') || '—'}</td><td>${row.from ? new Date(row.from).toLocaleDateString() : '—'}${row.to && row.to !== row.from ? ` – ${new Date(row.to).toLocaleDateString()}` : ''}</td><td><b>${row.cartons.toLocaleString()}</b></td><td>${row.piecework.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td><td>${total ? (row.cartons / total * 100).toFixed(1) : '0.0'}%</td></tr>`
  ).join('') || '<tr><td colspan="8">No rows match this period.</td></tr>';
  document.getElementById('performanceTotals').textContent = rows.length
    ? `${rows.length} packers · ${total.toLocaleString()} cartons · ${filtered.length} source rows`
    : 'Upload a report to begin.';
}

function readPieceworkFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = event => {
    try {
      const workbook = XLSX.read(event.target.result, { type: 'array', cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      pieceworkRows = rawRows.map(row => {
        const clean = {};
        Object.entries(row).forEach(([name, value]) => { clean[key(name)] = value; });
        return {
          packerId: clean.packerid,
          packerName: clean.packername || 'Unknown',
          employee: clean.employeenumber,
          line: clean.lineno ? `Line ${clean.lineno}` : '',
          date: dateValue(clean.packeddate),
          packType: clean.packtype,
          cartons: num(clean.ctns),
          piecework: num(clean.piecework)
        };
      }).filter(row => row.packerName !== 'Unknown' || row.packerId);
      document.getElementById('uploadState').textContent = `${pieceworkRows.length} rows loaded`;
      document.getElementById('uploadState').className = 'badge active';
      if (!document.getElementById('performanceDate').value && pieceworkRows.length) {
        const latest = pieceworkRows.map(row => row.date).filter(Boolean).sort().pop();
        if (latest) document.getElementById('performanceDate').value = new Date(latest).toISOString().slice(0, 10);
      }
      renderPiecework();
    } catch (error) {
      console.error('Could not read packer performance report:', error);
      document.getElementById('uploadState').textContent = 'Could not read file';
      document.getElementById('uploadState').className = 'badge paused';
    }
  };
  reader.readAsArrayBuffer(file);
}

const xlsxScript = document.createElement('script');
xlsxScript.src = '/node_modules/xlsx/dist/xlsx.full.min.js';
xlsxScript.onload = installReportUpload;
document.head.append(xlsxScript);
