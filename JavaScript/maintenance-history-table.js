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

  const render = (panel, rows, source = '') => {
    const body = panel.querySelector('[data-history-body]');
    const status = panel.querySelector('[data-history-status]');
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
        </tr>`).join('')
      : '<tr><td colspan="7" class="maintenance-history-empty">No maintenance history recorded yet.</td></tr>';
  };

  const load = async panel => {
    const status = panel.querySelector('[data-history-status]');
    status.textContent = 'Loading…';
    try {
      const supabase = await window.packhouseSupabaseReady;
      const { data, error } = await supabase
        .from('maintenance_history')
        .select('line,component,status,fault,started_at,completed_at,duration_minutes,updated_at')
        .eq('equipment', config.equipment)
        .order('started_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      render(panel, data || []);
    } catch (error) {
      const localRows = readLocalRows();
      if (localRows.length) {
        render(panel, localRows, 'Browser records');
      } else {
        render(panel, [], 'Unavailable');
        panel.querySelector('[data-history-body]').innerHTML = `<tr><td colspan="7" class="maintenance-history-empty">${escapeHtml(error.message || 'Maintenance history is unavailable.')}</td></tr>`;
      }
    }
  };

  const initialize = () => {
    if (document.querySelector('[data-maintenance-history-table]')) return;
    const anchor = document.querySelector('.layout-wrapper, .board-wrap');
    if (!anchor) return;

    const panel = document.createElement('section');
    panel.className = 'maintenance-history-table';
    panel.setAttribute('data-maintenance-history-table', 'true');
    panel.innerHTML = `<div class="maintenance-history-heading">
      <div><h2>${escapeHtml(config.label)} History</h2><p>Recent maintenance events for this equipment</p></div>
      <span class="maintenance-history-status-label" data-history-status>Loading…</span>
    </div>
    <div class="maintenance-history-scroll"><table><thead><tr><th>Line</th><th>Component</th><th>Status</th><th>Fault</th><th>Started</th><th>Completed</th><th>Duration</th></tr></thead><tbody data-history-body><tr><td colspan="7" class="maintenance-history-empty">Loading history…</td></tr></tbody></table></div>`;
    anchor.insertAdjacentElement('afterend', panel);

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
