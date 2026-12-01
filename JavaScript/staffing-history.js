(() => {
  const pageSize = 50;
  let offset = 0;
  const rowsElement = document.getElementById('staffingHistoryRows');
  const statusElement = document.getElementById('staffingHistoryStatus');
  const olderButton = document.getElementById('loadOlderStaffing');

  function addRow(record) {
    const row = document.createElement('tr');
    const [year, month, day] = record.record_date.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const values = [
      date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }),
      Number(record.workers_present).toLocaleString(),
      Number(record.workers_absent).toLocaleString(),
      Number(record.packers_present).toLocaleString(),
      Number(record.packers_absent).toLocaleString()
    ];
    for (const value of values) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    rowsElement.append(row);
  }

  async function loadOlder() {
    olderButton.disabled = true;
    statusElement.textContent = 'Loading staffing records…';
    try {
      const supabase = await window.packhouseSupabaseReady;
      const { data, error } = await supabase
        .from('staffing_daily_attendance')
        .select('record_date,workers_present,workers_absent,packers_present,packers_absent')
        .order('record_date', { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;

      const records = data || [];
      if (offset === 0) rowsElement.replaceChildren();
      records.forEach(addRow);
      offset += records.length;
      olderButton.hidden = records.length < pageSize;
      statusElement.textContent = offset ? `${offset.toLocaleString()} daily attendance records shown.` : 'No staffing attendance records have been saved yet.';
    } catch (error) {
      if (offset === 0) {
        rowsElement.replaceChildren();
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 5;
        cell.textContent = `Staffing history unavailable: ${error.message || 'check Supabase setup and permissions.'}`;
        row.append(cell);
        rowsElement.append(row);
      }
      statusElement.textContent = `Unable to load staffing history: ${error.message || 'Supabase request failed.'}`;
      console.error('Staffing history load failed:', error);
    } finally {
      olderButton.disabled = false;
    }
  }

  olderButton.addEventListener('click', loadOlder);
  loadOlder();
})();
