(() => {
  const page = window.location.pathname.split('/').pop().toLowerCase();
  const configs = {
    'maf-rhoda-sizer-greenline.html': {
      key: 'greenlineSizerMaintenance',
      equipment: 'Greenline Sizer',
      label: 'Greenline Sizer',
    },
    'greenline-infeed.html': {
      key: 'greenlineInfeedMaintenance',
      equipment: 'Greenline Infeed',
      label: 'Greenline Infeed',
    },
    'blueline-sizer.html': {
      key: 'bluelineSizerMaintenance',
      equipment: 'Blueline Sizer',
      label: 'Blueline Sizer',
    },
    'blueline-infeed.html': {
      key: 'bluelineInfeedMaintenance',
      equipment: 'Blueline Infeed',
      label: 'Blueline Infeed',
    },
  };
  const config = configs[page];
  if (!config) return;

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);

  const formatDate = value => value
    ? new Date(value).toLocaleString('en-ZA')
    : '—';

  const minutesFor = row => {
    if (row.status === 'maintenance' && row.started_at) {
      return Math.max(0, Math.floor((Date.now() - new Date(row.started_at).getTime()) / 60000));
    }
    if (row.duration_minutes != null) return Math.max(0, Number(row.duration_minutes) || 0);
    return Math.max(0, Math.floor((Number(row.durationMs) || 0) / 60000));
  };

  const formatDuration = minutes => {
    const total = Math.max(0, Number(minutes) || 0);
    return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}m`;
  };

  const displayStatus = row => {
    if (row.status === 'maintenance' && row.fault === 'Full tables stopped') return 'Stopped';
    if (row.status === 'maintenance' && row.fault === 'Lot End') return 'Lot End';
    return row.status === 'maintenance' ? 'Under Maintenance' : 'Operational';
  };

  const readLocalRows = () => {
    try {
      const state = JSON.parse(localStorage.getItem(config.key) || '{}');
      return Object.entries(state)
        .filter(([, item]) => item && (item.startedAt || item.completedAt))
        .map(([id, item]) => ({
          component: item.name || id.replaceAll('-', ' '),
          line: item.line || (config.equipment.startsWith('Blueline') ? 'Blueline' : 'Greenline'),
          status: item.status === 'maintenance' ? 'maintenance' : 'operational',
          fault: item.fault || '',
          started_at: item.startedAt || item.completedAt,
          completed_at: item.completedAt || null,
          durationMs: item.durationMs || 0,
        }))
        .sort((a, b) => new Date(b.started_at || 0) - new Date(a.started_at || 0));
    } catch {
      return [];
    }
  };

  let canDeleteRecords = false;
  let currentRows = [];

  const render = (panel, rows, source = '', canDelete = false) => {
    const body = panel.querySelector('[data-history-body]');
    const status = panel.querySelector('[data-history-status]');
    const actionHeader = panel.querySelector('[data-history-action-header]');
    const showDelete = Boolean(canDelete && !source);
    if (actionHeader) actionHeader.hidden = !showDelete;
    const columnCount = showDelete ? 8 : 7;
    currentRows = rows;
    status.textContent = source || `${rows.length} record${rows.length === 1 ? '' : 's'}`;
    body.innerHTML = rows.length
      ? rows.map(row => `<tr>
          <td>${escapeHtml(row.line || '—')}</td>
          <td>${escapeHtml(row.component || '—')}</td>
          <td><span class="maintenance-history-status maintenance-history-status--${row.status === 'maintenance' ? 'maintenance' : 'operational'}">${escapeHtml(displayStatus(row))}</span></td>
          <td>${escapeHtml(row.fault || '—')}</td>
          <td>${escapeHtml(formatDate(row.started_at))}</td>
          <td>${escapeHtml(formatDate(row.completed_at))}</td>
          <td>${formatDuration(minutesFor(row))}</td>
          ${showDelete && row.id ? `<td class="maintenance-history-action-col"><button class="maintenance-history-delete-btn" type="button" data-delete-id="${escapeHtml(row.id)}" aria-label="Delete maintenance record for ${escapeHtml(row.component || 'component')}">Delete</button></td>` : showDelete ? '<td class="maintenance-history-action-col"></td>' : ''}
        </tr>`).join('')
      : `<tr><td colspan="${columnCount}" class="maintenance-history-empty">No maintenance history recorded yet.</td></tr>`;
  };

  const load = async panel => {
    const status = panel.querySelector('[data-history-status]');
    status.textContent = 'Loading…';
    try {
      const supabase = await window.packhouseSupabaseReady;
      const [
        { data, error },
        { data: isManager, error: roleError },
        { data: canDeletePermission, error: permissionError }
      ] = await Promise.all([
        supabase
          .from('maintenance_history')
          .select('id,line,component,status,fault,started_at,completed_at,duration_minutes,updated_at')
          .eq('equipment', config.equipment)
          .order('started_at', { ascending: false })
          .limit(100),
        supabase.rpc('has_role', { required_role: 'manager' }),
        supabase.rpc('has_permission', { required_module: 'maintenance', required_action: 'delete' })
      ]);
      if (error) throw error;
      canDeleteRecords = !roleError && isManager === true && !permissionError && canDeletePermission === true;
      render(panel, data || [], '', canDeleteRecords);
    } catch (error) {
      canDeleteRecords = false;
      const localRows = readLocalRows();
      if (localRows.length) {
        render(panel, localRows, 'Browser records', false);
      } else {
        render(panel, [], 'Unavailable', false);
        panel.querySelector('[data-history-body]').innerHTML = `<tr><td colspan="7" class="maintenance-history-empty">${escapeHtml(error.message || 'Maintenance history is unavailable.')}</td></tr>`;
      }
    }
  };

  const deleteRecord = async (panel, rowId, button) => {
    if (!canDeleteRecords || !rowId) return;
    const record = currentRows.find(item => String(item.id) === String(rowId));
    const label = record
      ? `${record.line || config.label} · ${record.component || 'component'} (${formatDate(record.started_at)})`
      : 'this maintenance record';
    if (!confirm(`Delete maintenance record for ${label}? This cannot be undone.`)) return;

    button.disabled = true;
    button.textContent = 'Deleting…';
    try {
      const supabase = await window.packhouseSupabaseReady;
      const { data: deletedRows, error } = await supabase
        .from('maintenance_history')
        .delete()
        .eq('id', rowId)
        .select('id');
      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error('Only the Manager can delete maintenance records, or the record was already removed.');
      }
      if (typeof window.packhouseMaintenanceSync === 'function') {
        await window.packhouseMaintenanceSync();
      }
      await load(panel);
    } catch (error) {
      alert(`Could not delete maintenance record: ${error.message || 'Unknown error'}`);
      button.disabled = false;
      button.textContent = 'Delete';
    }
  };

  const initialize = () => {
    if (document.querySelector('[data-maintenance-history-table]')) return;
    const anchor = document.querySelector('[data-board-frame], .layout-wrapper, .board-wrap, .canvas-wrap');
    if (!anchor) return;

    const panel = document.createElement('section');
    panel.className = 'maintenance-history-table';
    panel.setAttribute('data-maintenance-history-table', 'true');
    panel.innerHTML = `<div class="maintenance-history-heading">
      <div><h2>${escapeHtml(config.label)} History</h2><p>Recent maintenance events for this equipment</p></div>
      <span class="maintenance-history-status-label" data-history-status>Loading…</span>
    </div>
    <div class="maintenance-history-scroll"><table><thead><tr><th>Line</th><th>Component</th><th>Status</th><th>Fault</th><th>Started</th><th>Completed</th><th>Duration</th><th class="maintenance-history-action-col" data-history-action-header hidden>Action</th></tr></thead><tbody data-history-body><tr><td colspan="7" class="maintenance-history-empty">Loading history…</td></tr></tbody></table></div>`;
    anchor.insertAdjacentElement('afterend', panel);

    panel.querySelector('[data-history-body]').addEventListener('click', event => {
      const button = event.target.closest('button[data-delete-id]');
      if (button) deleteRecord(panel, button.dataset.deleteId, button);
    });

    let refreshTimer;
    const refresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => load(panel), 700);
    };
    window.addEventListener('packhouseMaintenanceUpdated', refresh);
    window.addEventListener('packhouseMaintenanceSynced', refresh);
    load(panel);
    window.setInterval(() => load(panel), 30000);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else initialize();
})();
