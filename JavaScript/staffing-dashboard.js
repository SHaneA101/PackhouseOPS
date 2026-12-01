(() => {
  const grid = document.querySelector('.grid');
  if (!grid) return;

  const card = document.createElement('section');
  card.id = 'staffingSummaryCard';
  card.className = 'card full';
  card.innerHTML = '<div class="label">Workers &amp; Packers · This week</div><div class="muted">Loading attendance from Supabase…</div>';
  grid.prepend(card);
  let summaryLoadInProgress = false;

  function dateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function currentWeekRange() {
    const today = new Date();
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const sunday = new Date(monday);
    sunday.setDate(sunday.getDate() + 6);
    return { monday, sunday, today };
  }

  function number(value) {
    return Number(value || 0).toLocaleString();
  }

  function average(value, count) {
    return count ? (value / count).toLocaleString(undefined, { maximumFractionDigits: 1 }) : '—';
  }

  function rate(absent, present) {
    const total = absent + present;
    return total ? `${((absent / total) * 100).toFixed(1)}% absenteeism` : '—';
  }

  function dayLabel(value) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function renderRows(data, start) {
    const byDate = new Map(data.map(row => [row.record_date, row]));
    const rows = [];
    for (let offset = 0; offset < 7; offset += 1) {
      const date = new Date(start);
      date.setDate(date.getDate() + offset);
      const key = dateKey(date);
      const row = byDate.get(key);
      rows.push(`<tr><td>${dayLabel(key)}</td><td>${row ? number(row.workers_present) : '—'}</td><td>${row ? number(row.workers_absent) : '—'}</td><td>${row ? number(row.packers_present) : '—'}</td><td>${row ? number(row.packers_absent) : '—'}</td></tr>`);
    }
    return rows.join('');
  }

  async function loadSummary() {
    if (summaryLoadInProgress) return;
    summaryLoadInProgress = true;
    const { monday, sunday, today } = currentWeekRange();
    const start = dateKey(monday);
    const end = dateKey(sunday);
    try {
      const supabase = await window.packhouseSupabaseReady;
      const { data, error } = await supabase
        .from('staffing_daily_attendance')
        .select('record_date,workers_present,workers_absent,packers_present,packers_absent')
        .gte('record_date', start)
        .lte('record_date', end)
        .order('record_date', { ascending: true });
      if (error) throw error;

      const records = data || [];
      const totals = records.reduce((summary, row) => {
        summary.workersPresent += Number(row.workers_present);
        summary.workersAbsent += Number(row.workers_absent);
        summary.packersPresent += Number(row.packers_present);
        summary.packersAbsent += Number(row.packers_absent);
        return summary;
      }, { workersPresent: 0, workersAbsent: 0, packersPresent: 0, packersAbsent: 0 });
      const daysRecorded = records.length;
      const workersPresent = daysRecorded ? totals.workersPresent / daysRecorded : 0;
      const workersAbsent = daysRecorded ? totals.workersAbsent / daysRecorded : 0;
      const packersPresent = daysRecorded ? totals.packersPresent / daysRecorded : 0;
      const packersAbsent = daysRecorded ? totals.packersAbsent / daysRecorded : 0;
      const weekText = `${monday.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${sunday.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
      const daysElapsed = Math.min(7, Math.floor((today - monday) / 86400000) + 1);

      card.innerHTML = `
        <div class="label">Workers &amp; Packers · This week</div>
        <div class="live-heading"><div><span class="eyebrow">${weekText}</span><h2 style="margin:4px 0 0;color:#fff;font-size:1.2rem">${records.length ? `${records.length} of ${daysElapsed} days recorded this week` : 'No attendance recorded this week'}</h2></div><span class="connection-badge">WEEKLY</span></div>
        <div class="live-summary" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <div><span>Avg. workers present / day</span><strong>${average(totals.workersPresent, daysRecorded)}</strong><small>Avg. headcount ${average(totals.workersPresent + totals.workersAbsent, daysRecorded)} · Avg. absent ${average(totals.workersAbsent, daysRecorded)} · ${rate(workersAbsent, workersPresent)}</small></div>
          <div><span>Avg. packers present / day</span><strong>${average(totals.packersPresent, daysRecorded)}</strong><small>Avg. headcount ${average(totals.packersPresent + totals.packersAbsent, daysRecorded)} · Avg. absent ${average(totals.packersAbsent, daysRecorded)} · ${rate(packersAbsent, packersPresent)}</small></div>
        </div>
        <div class="meta"><a class="history-link" href="workforce-absence.html">Update weekly attendance →</a><a class="history-link" href="history.html#staffing-history">View staffing history →</a></div>`;
    } catch (error) {
      card.innerHTML = '<div class="label">Workers &amp; Packers · This week</div><p role="status" class="muted"></p><div class="meta"><a class="history-link" href="workforce-absence.html">Open weekly attendance →</a></div>';
      card.querySelector('p').textContent = `Attendance unavailable: ${error.message || 'check Supabase setup and permissions.'}`;
      console.error('Dashboard staffing summary failed:', error);
    } finally {
      summaryLoadInProgress = false;
    }
  }

  loadSummary();
  window.setInterval(() => {
    if (document.visibilityState === 'visible') loadSummary();
  }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') loadSummary();
  });
})();
