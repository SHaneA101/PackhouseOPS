(() => {
  const columns = ['workers_present', 'workers_absent', 'packers_present', 'packers_absent'];
  const weekInput = document.getElementById('weekStart');
  const rowsElement = document.getElementById('attendanceRows');
  const statusElement = document.getElementById('saveStatus');
  const attendanceTab = document.getElementById('attendanceTab');
  const wagesTab = document.getElementById('wagesTab');
  const attendancePanel = document.getElementById('attendancePanel');
  const wagesPanel = document.getElementById('wagesPanel');
  const passwordDialog = document.getElementById('managerPasswordDialog');
  const passwordForm = document.getElementById('managerPasswordForm');
  const wageInput = document.getElementById('averageWage');
  const periodInput = document.getElementById('wagePeriod');
  const paidDaysInput = document.getElementById('paidDays');
  const paidHoursInput = document.getElementById('paidHours');
  const workersInput = document.getElementById('totalWorkers');
  const wageStatus = document.getElementById('wageStatus');
  let managerUnlocked = false;
  let attendanceChart;
  let absenceRateChart;
  let attendanceSummary = { days: 0, totalAbsent: 0 };

  function selectTab(tab) {
    const showWages = tab === 'wages';
    attendanceTab.setAttribute('aria-selected', String(!showWages));
    wagesTab.setAttribute('aria-selected', String(showWages));
    attendancePanel.hidden = showWages;
    wagesPanel.hidden = !showWages;
  }

  function updateWageTotal() {
    const wage = Number(wageInput.value);
    const workers = Number(workersInput.value);
    const days = Number(paidDaysInput.value);
    const hours = Number(paidHoursInput.value);
    const basis = periodInput.value;
    const perMinute = basis === 'hourly' ? wage / 60 : basis === 'daily' ? wage / (hours * 60) : wage / (days * hours * 60);
    const fmt = value => `R ${((Number.isFinite(value) && value >= 0) ? value : 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    document.getElementById('wageTotal').textContent = fmt(wage * workers);
    document.getElementById('wagePerMinute').textContent = fmt(perMinute);
    document.getElementById('workforcePerMinute').textContent = fmt(perMinute * workers);
    document.getElementById('lineCostPerMinute').textContent = fmt(perMinute * workers);
    document.getElementById('absentWageEstimate').textContent = attendanceSummary.days
      ? fmt((attendanceSummary.totalAbsent / attendanceSummary.days) * perMinute * hours * 60)
      : '—';
    return { perMinute, perDay: perMinute * hours * 60 };
  }

  async function loadWageSettings() {
    wageStatus.textContent = 'Loading saved wage settings…';
    try {
      const supabase = await window.packhouseSupabaseReady;
      const { data, error } = await supabase.from('staffing_wage_settings').select('average_wage,total_workers,wage_period,paid_days_per_period,paid_hours_per_day').eq('id', 1).maybeSingle();
      if (error) throw error;
      wageInput.value = data ? String(data.average_wage) : '38.50';
      workersInput.value = data ? String(data.total_workers) : '0';
      periodInput.value = data?.wage_period || 'hourly';
      paidDaysInput.value = data?.paid_days_per_period ?? (periodInput.value === 'weekly' ? '5' : '26');
      paidHoursInput.value = data?.paid_hours_per_day ?? '8';
      updateWageTotal();
      wageStatus.textContent = data ? 'Saved wage settings loaded.' : 'Default wage and worker count loaded. Save to store these settings.';
    } catch (error) {
      wageStatus.textContent = `Unable to load wage settings: ${error.message || 'Supabase request failed.'}`;
    }
  }

  function percentage(absent, present) {
    const headcount = absent + present;
    return headcount ? (absent / headcount) * 100 : 0;
  }

  async function loadAttendanceAnalysis() {
    const analysisStatus = document.getElementById('analysisStatus');
    analysisStatus.textContent = 'Loading attendance trends…';
    try {
      const supabase = await window.packhouseSupabaseReady;
      const endDate = new Date();
      const startDate = new Date(endDate);
      startDate.setDate(startDate.getDate() - 27);
      const { data, error } = await supabase.from('staffing_daily_attendance')
        .select('record_date,workers_present,workers_absent,packers_present,packers_absent')
        .gte('record_date', dateKey(startDate)).lte('record_date', dateKey(endDate)).order('record_date', { ascending: true });
      if (error) throw error;
      const records = data || [];
      const total = records.reduce((sum, row) => ({
        workersPresent: sum.workersPresent + Number(row.workers_present || 0),
        workersAbsent: sum.workersAbsent + Number(row.workers_absent || 0),
        packersPresent: sum.packersPresent + Number(row.packers_present || 0),
        packersAbsent: sum.packersAbsent + Number(row.packers_absent || 0)
      }), { workersPresent: 0, workersAbsent: 0, packersPresent: 0, packersAbsent: 0 });
      const days = records.length;
      const fmtCount = value => days ? (value / days).toLocaleString(undefined, { maximumFractionDigits: 1 }) : '—';
      const fmtRate = (absent, present) => (absent + present) ? `${((absent / (absent + present)) * 100).toFixed(1)}%` : '—';
      attendanceSummary = { days, totalAbsent: total.workersAbsent + total.packersAbsent };
      updateWageTotal();
      document.getElementById('avgWorkersAbsent').textContent = fmtCount(total.workersAbsent);
      document.getElementById('avgPackersAbsent').textContent = fmtCount(total.packersAbsent);
      document.getElementById('workersAbsenceRate').textContent = fmtRate(total.workersAbsent, total.workersPresent);
      document.getElementById('packersAbsenceRate').textContent = fmtRate(total.packersAbsent, total.packersPresent);

      const labels = records.map(row => new Date(`${row.record_date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }));
      const chartOptions = { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#cbd5e1' } } }, scales: { x: { ticks: { color: '#94a3b8' }, grid: { color: '#26384a' } }, y: { beginAtZero: true, ticks: { color: '#94a3b8' }, grid: { color: '#26384a' } } } };
      attendanceChart?.destroy();
      absenceRateChart?.destroy();
      attendanceChart = new Chart(document.getElementById('attendanceChart'), {
        type: 'bar', data: { labels, datasets: [
          { label: 'Workers present', data: records.map(row => row.workers_present), backgroundColor: '#00b8c4' },
          { label: 'Workers absent', data: records.map(row => row.workers_absent), backgroundColor: '#ff647c' },
          { label: 'Packers present', data: records.map(row => row.packers_present), backgroundColor: '#0088ff' },
          { label: 'Packers absent', data: records.map(row => row.packers_absent), backgroundColor: '#f59e0b' }
        ] }, options: { ...chartOptions, scales: { ...chartOptions.scales, x: { ...chartOptions.scales.x, stacked: true }, y: { ...chartOptions.scales.y, stacked: true } } }
      });
      absenceRateChart = new Chart(document.getElementById('absenceRateChart'), {
        type: 'line', data: { labels, datasets: [
          { label: 'Workers absenteeism %', data: records.map(row => percentage(Number(row.workers_absent), Number(row.workers_present))), borderColor: '#20c997', backgroundColor: '#20c99733', tension: .25 },
          { label: 'Packers absenteeism %', data: records.map(row => percentage(Number(row.packers_absent), Number(row.packers_present))), borderColor: '#ff647c', backgroundColor: '#ff647c33', tension: .25 }
        ] }, options: { ...chartOptions, scales: { ...chartOptions.scales, y: { ...chartOptions.scales.y, max: 100, ticks: { ...chartOptions.scales.y.ticks, callback: value => `${value}%` } } } }
      });
      analysisStatus.textContent = days ? `Based on ${days} recorded attendance day${days === 1 ? '' : 's'} in the last 28 days.` : 'No attendance records found in the last 28 days.';
    } catch (error) {
      analysisStatus.textContent = `Unable to load attendance analysis: ${error.message || 'Supabase request failed.'}`;
    }
  }

  function formatElapsed(milliseconds) {
    const seconds = Math.max(0, Math.floor(milliseconds / 1000));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainder = seconds % 60;
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(remainder).padStart(2, '0')}s`;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  }

  async function loadMaintenanceStoppages() {
    const status = document.getElementById('stoppageStatus');
    status.textContent = 'Loading maintenance stoppages…';
    try {
      const supabase = await window.packhouseSupabaseReady;
      const [activeResult, historyResult, rateResult] = await Promise.all([
        supabase.from('maintenance_history').select('line,equipment,component,status,fault,started_at,completed_at,duration_minutes').eq('status', 'maintenance').order('started_at', { ascending: false }),
        supabase.from('maintenance_history').select('line,equipment,component,status,fault,started_at,completed_at,duration_minutes').eq('status', 'operational').order('started_at', { ascending: false }).limit(10),
        supabase.rpc('get_workforce_wage_cost_per_minute')
      ]);
      if (activeResult.error) throw activeResult.error;
      if (historyResult.error) throw historyResult.error;
      if (rateResult.error) throw rateResult.error;
      const rows = [...(activeResult.data || []), ...(historyResult.data || [])];
      const perMinute = Number(rateResult.data || 0);
      const now = Date.now();
      const details = rows.map(row => {
        const active = row.status === 'maintenance';
        const started = new Date(row.started_at).getTime();
        const minutes = active && Number.isFinite(started)
          ? Math.max(0, (now - started) / 60000)
          : Math.max(0, Number(row.duration_minutes || 0));
        return { row, active, minutes };
      });
       const costRows = window.groupMaintenanceCostRows(details, detail => detail.minutes, detail => detail.row);
       const activeGroups = costRows.groups.filter(group => group.rows.some(({ item }) => item.active));
      document.getElementById('lineCostPerMinute').textContent = `R ${perMinute.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
       document.getElementById('activeStoppageCount').textContent = String(activeGroups.length);
       document.getElementById('stopCost').textContent = `R ${(activeGroups.reduce((sum, group) => sum + group.minutes * perMinute, 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      const body = document.getElementById('maintenanceStoppageRows');
       body.innerHTML = details.length ? details.map((detail, index) => { const { row, active } = detail; const group = costRows.rowGroups[index]; const minutes = group?.minutes ?? detail.minutes; return `<tr><td>${escapeHtml(row.line || 'Unassigned')}</td><td>${escapeHtml(row.equipment)}</td><td>${escapeHtml(row.component)}</td><td>${active ? 'STOPPED' : 'Completed'}</td><td>${escapeHtml(new Date(row.started_at).toLocaleString())}</td><td>${active ? formatElapsed(now - new Date(row.started_at).getTime()) : formatElapsed(minutes * 60000)}</td><td>R ${(minutes * perMinute).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>`; }).join('') : '<tr><td colspan="7" class="empty">No stoppages recorded yet. Start a maintenance event on a line board to begin timing.</td></tr>';
       const activeRows = details.filter(detail => detail.active);
       status.textContent = `Showing ${activeGroups.length} active stoppage${activeGroups.length === 1 ? '' : 's'} across ${activeRows.length} component${activeRows.length === 1 ? '' : 's'} and the latest ${details.length - activeRows.length} completed event${details.length - activeRows.length === 1 ? '' : 's'}.`;
    } catch (error) {
      status.textContent = `Unable to load stoppages: ${error.message || 'Supabase request failed.'}`;
    }
  }

  function toDate(value) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  function dateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function mondayOf(date) {
    const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return monday;
  }

  function shiftWeek(amount) {
    const start = toDate(weekInput.value);
    start.setDate(start.getDate() + amount * 7);
    weekInput.value = dateKey(start);
    loadWeek();
  }

  function setStatus(message, type = '') {
    statusElement.textContent = message;
    statusElement.className = type;
  }

  function buildRows(records) {
    const recordByDate = new Map(records.map(record => [record.record_date, record]));
    const start = toDate(weekInput.value);
    rowsElement.replaceChildren();

    for (let day = 0; day < 7; day += 1) {
      const date = new Date(start);
      date.setDate(date.getDate() + day);
      const key = dateKey(date);
      const record = recordByDate.get(key);
      const row = document.createElement('tr');
      const dateCell = document.createElement('td');
      dateCell.textContent = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const dayName = document.createElement('span');
      dayName.className = 'day-name';
      dayName.textContent = date.toLocaleDateString(undefined, { weekday: 'long' });
      dateCell.append(dayName);
      row.append(dateCell);

      for (const column of columns) {
        const cell = document.createElement('td');
        const input = document.createElement('input');
        input.type = 'number';
        input.min = '0';
        input.max = '2147483647';
        input.step = '1';
        input.required = true;
        input.inputMode = 'numeric';
        input.dataset.date = key;
        input.dataset.column = column;
        input.setAttribute('aria-label', `${date.toLocaleDateString(undefined, { weekday: 'long' })} ${column.replace('_', ' ')}`);
        input.value = record ? String(record[column]) : '';
        cell.append(input);
        row.append(cell);
      }

      const saveCell = document.createElement('td');
      const saveButton = document.createElement('button');
      saveButton.type = 'button';
      saveButton.className = 'primary';
      saveButton.dataset.saveDate = key;
      saveButton.textContent = 'Save day';
      saveCell.append(saveButton);
      row.append(saveCell);
      rowsElement.append(row);
    }
  }

  async function loadWeek() {
    setStatus('Loading attendance…');
    try {
      const supabase = await window.packhouseSupabaseReady;
      const start = weekInput.value;
      const end = dateKey(new Date(toDate(start).setDate(toDate(start).getDate() + 6)));
      const { data, error } = await supabase
        .from('staffing_daily_attendance')
        .select('record_date,workers_present,workers_absent,packers_present,packers_absent')
        .gte('record_date', start)
        .lte('record_date', end)
        .order('record_date', { ascending: true });
      if (error) throw error;
      buildRows(data || []);
      setStatus((data || []).length ? 'Saved days loaded. You can update any day below.' : 'No attendance saved for this week yet.');
    } catch (error) {
      rowsElement.replaceChildren();
      setStatus(`Unable to load attendance: ${error.message || 'Supabase request failed.'}`, 'error');
      console.error('Staffing attendance load failed:', error);
    }
  }

  weekInput.addEventListener('change', () => {
    if (!weekInput.value) return;
    weekInput.value = dateKey(mondayOf(toDate(weekInput.value)));
    loadWeek();
  });
  document.getElementById('previousWeek').addEventListener('click', () => shiftWeek(-1));
  document.getElementById('nextWeek').addEventListener('click', () => shiftWeek(1));
  document.getElementById('currentWeek').addEventListener('click', () => {
    weekInput.value = dateKey(mondayOf(new Date()));
    loadWeek();
  });

  attendanceTab.addEventListener('click', () => selectTab('attendance'));
  wagesTab.addEventListener('click', () => {
    if (managerUnlocked) {
      selectTab('wages');
      loadAttendanceAnalysis();
      return;
    }
    document.getElementById('managerAccessError').textContent = '';
    document.getElementById('managerPassword').value = '';
    passwordDialog.showModal();
  });
  document.getElementById('cancelManagerAccess').addEventListener('click', () => passwordDialog.close());
  passwordForm.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = passwordForm.querySelector('button[type="submit"]');
    const errorElement = document.getElementById('managerAccessError');
    submit.disabled = true;
    errorElement.textContent = 'Checking manager access…';
    try {
      const supabase = await window.packhouseSupabaseReady;
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user?.email) throw new Error('Sign in again before opening wage settings.');
      const { error: passwordError } = await supabase.auth.signInWithPassword({ email: user.email, password: document.getElementById('managerPassword').value });
      if (passwordError) throw new Error('The password is incorrect.');
      const { data: isManager, error: roleError } = await supabase.rpc('has_permission', { required_module: 'staffing', required_action: 'delete' });
      if (roleError) throw roleError;
      if (!isManager) throw new Error('This account does not have manager access.');
      managerUnlocked = true;
      passwordDialog.close();
      selectTab('wages');
      await Promise.all([loadWageSettings(), loadAttendanceAnalysis(), loadMaintenanceStoppages()]);
    } catch (error) {
      errorElement.textContent = error.message || 'Unable to verify manager access.';
    } finally {
      submit.disabled = false;
    }
  });

  [wageInput, paidDaysInput, paidHoursInput, workersInput]
    .forEach(input => input.addEventListener('input', updateWageTotal));
  periodInput.addEventListener('change', () => {
    if (periodInput.value === 'weekly') paidDaysInput.value = '5';
    if (periodInput.value === 'monthly') paidDaysInput.value = '26';
    if (periodInput.value === 'daily' || periodInput.value === 'hourly') paidDaysInput.value = '1';
    updateWageTotal();
  });
  document.getElementById('saveWages').addEventListener('click', async event => {
    const button = event.currentTarget;
    const wage = Number(wageInput.value);
    const workers = Number(workersInput.value);
    const paidDays = Number(paidDaysInput.value);
    const paidHours = Number(paidHoursInput.value);
    if (!wageInput.value.trim() || !Number.isFinite(wage) || wage < 0 || !Number.isSafeInteger(workers) || workers < 0 || !workersInput.value.trim() || !Number.isSafeInteger(paidDays) || paidDays < 1 || paidDays > 31 || !Number.isFinite(paidHours) || paidHours <= 0 || paidHours > 24) {
      wageStatus.textContent = 'Enter a valid wage, worker count, 1–31 paid workdays, and 0–24 paid hours per workday.';
      return;
    }
    button.disabled = true;
    wageStatus.textContent = 'Saving wage settings…';
    try {
      const supabase = await window.packhouseSupabaseReady;
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error('Sign in again before saving wage settings.');
      const { error } = await supabase.from('staffing_wage_settings').upsert({ id: 1, average_wage: wage, total_workers: workers, wage_period: periodInput.value, paid_days_per_period: paidDays, paid_hours_per_day: paidHours, updated_by: user.id }, { onConflict: 'id' });
      if (error) throw error;
      wageStatus.textContent = 'Wage settings saved.';
      updateWageTotal();
      await Promise.all([loadAttendanceAnalysis(), loadMaintenanceStoppages()]);
    } catch (error) {
      wageStatus.textContent = `Unable to save wage settings: ${error.message || 'Supabase request failed.'}`;
    } finally {
      button.disabled = false;
    }
  });

  window.setInterval(() => {
    if (managerUnlocked && !wagesPanel.hidden) loadMaintenanceStoppages();
  }, 15000);

  rowsElement.addEventListener('click', async event => {
    const saveButton = event.target.closest('button[data-save-date]');
    if (!saveButton) return;
    const date = saveButton.dataset.saveDate;
    const inputs = [...rowsElement.querySelectorAll(`input[data-date="${date}"]`)];
    const entry = { record_date: date };
    for (const input of inputs) {
      const value = input.value.trim();
      if (!/^\d+$/.test(value)) {
        input.focus();
        setStatus(`Enter a whole number of zero or more for all counts on ${date}.`, 'error');
        return;
      }
      const count = Number(value);
      if (!Number.isSafeInteger(count) || count > 2147483647) {
        input.focus();
        setStatus('Attendance counts must be whole numbers no greater than 2,147,483,647.', 'error');
        return;
      }
      entry[input.dataset.column] = count;
    }

    saveButton.disabled = true;
    saveButton.textContent = 'Saving…';
    setStatus(`Saving attendance for ${date}…`);
    try {
      const supabase = await window.packhouseSupabaseReady;
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error('Sign in again before saving attendance.');

      const { error } = await supabase
        .from('staffing_daily_attendance')
        .upsert({ ...entry, updated_by: user.id }, { onConflict: 'record_date' });
      if (error) throw error;
      await loadWeek();
      if (managerUnlocked) await loadAttendanceAnalysis();
      setStatus(`Attendance for ${date} saved. Dashboard and history data are updated.`, 'success');
    } catch (error) {
      setStatus(`Unable to save attendance for ${date}: ${error.message || 'Supabase request failed.'}`, 'error');
      console.error('Staffing attendance save failed:', error);
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = 'Save day';
    }
  });

  weekInput.value = dateKey(mondayOf(new Date()));
  loadWeek();
})();
