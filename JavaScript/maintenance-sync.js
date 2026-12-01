(() => {
  const fullStopFault = 'Full tables stopped';
  const lotEndFault = 'Lot End';
  const page = location.pathname.split('/').pop().toLowerCase();
  const config = {
    'maf-rhoda-sizer-greenline.html': { key: 'greenlineSizerMaintenance', line: 'Greenline', equipment: 'Greenline Sizer', lineOptions: ['Greenline'] },
    'greenline-infeed.html': { key: 'greenlineInfeedMaintenance', line: 'Greenline', equipment: 'Greenline Infeed', lineOptions: ['Greenline'] },
    'blueline-sizer.html': { key: 'bluelineSizerMaintenance', line: 'Blueline', equipment: 'Blueline Sizer', lineOptions: ['Blueline 1', 'Blueline 2'] },
    'blueline-infeed.html': { key: 'bluelineInfeedMaintenance', line: 'Blueline', equipment: 'Blueline Infeed', lineOptions: ['Blueline 1', 'Blueline 2'] }
  }[page];
  if (!config) return;

  const readState = () => {
    try { return JSON.parse(localStorage.getItem(config.key) || '{}'); } catch { return {}; }
  };

  let lineSelect = null;
  let pendingSelectedLine = null;

  function inferLine(element) {
    if (config.lineOptions.length === 1) return config.lineOptions[0];
    if (element?.closest('#topTables') || element?.dataset.id === 'sizer-blueline2') return 'Blueline 2';
    if (element?.closest('#bottomTables') || element?.dataset.id === 'sizer-blueline1') return 'Blueline 1';
    const label = `${element?.dataset.name || ''} ${element?.dataset.id || ''} ${element?.textContent || ''}`;
    return /(?:line|sizer|table|bin|sorter|wax|brush|tunnel|flooder|elevator|spreader|belt|flume|finger|tipper|roller)\s*[-#]?\s*2\b/i.test(label)
      ? 'Blueline 2'
      : config.lineOptions[0];
  }

  function addLineSelector() {
    const info = document.querySelector('#maintenanceInfo, #maintenance-info');
    const host = info?.parentElement;
    if (!host || lineSelect) return;
    const field = document.createElement('label');
    field.textContent = 'Production line';
    field.style.cssText = 'display:block;margin-top:12px;color:#94a3b8;font-size:.8rem';
    lineSelect = document.createElement('select');
    lineSelect.id = 'maintenanceProductionLine';
    lineSelect.style.cssText = 'display:block;width:100%;margin-top:6px;padding:9px;border:1px solid #31506c;border-radius:6px;background:#0b131e;color:#e0f2fe';
    config.lineOptions.forEach(line => {
      const option = document.createElement('option');
      option.value = line;
      option.textContent = line;
      lineSelect.append(option);
    });
    field.append(lineSelect);
    host.append(field);

    document.addEventListener('click', event => {
      const component = event.target.closest('[data-id]');
      if (component) {
        const current = readState()[component.dataset.id];
        lineSelect.value = current?.line && config.lineOptions.includes(current.line)
          ? current.line
          : inferLine(component);
      }
      if (event.target.closest('#modalAction, #btn-schedule')) {
        pendingSelectedLine = lineSelect.value;
        setTimeout(() => { pendingSelectedLine = null; }, 0);
      }
    }, true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addLineSelector, { once: true });
  else addLineSelector();

  const applySharedState = async (supabase) => {
    const { data, error } = await supabase.from('maintenance_history')
      .select('component,line,status,fault,started_at,completed_at,duration_minutes,updated_at')
      .eq('equipment', config.equipment)
      .order('updated_at', { ascending: false });
    if (error) throw error;

    const latest = new Map();
    (data || []).forEach(row => { if (!latest.has(row.component)) latest.set(row.component, row); });
    const localState = readState();
    document.querySelectorAll('[data-id]').forEach(element => {
      const componentName = element.dataset.name || element.textContent.trim() || element.dataset.id;
      const row = latest.get(componentName) || latest.get(element.dataset.id);
      if (!row) {
        const local = element.dataset.id ? localState[element.dataset.id] : null;
        if (local && !local.syncPending && (local.startedAt || local.completedAt)) {
          delete localState[element.dataset.id];
          element.classList.remove('maintenance', 'stopped', 'lot-end');
          if (['table', 'bin', 'conveyor', 'sizer-band', 'camera-box', 'equipment', 'comp', 'peach-top'].some(className => element.classList.contains(className))) {
            element.classList.add('operational');
          }
        }
        return;
      }
      const local = element.dataset.id ? localState[element.dataset.id] : null;
      const localTime = new Date(local?.completedAt || local?.updatedAt || local?.startedAt || 0).getTime();
      const remoteTime = new Date(row.updated_at || row.completed_at || row.started_at || 0).getTime();
      const useLocal = local && (local.syncPending || localTime > remoteTime);
      const state = useLocal ? local : row;
      const underMaintenance = state.status === 'maintenance';
      element.classList.toggle('maintenance', underMaintenance);
      element.classList.toggle('stopped', underMaintenance && state.fault === fullStopFault);
      element.classList.toggle('lot-end', underMaintenance && state.fault === lotEndFault);
      if (underMaintenance) element.classList.remove('operational');
      else if (['table', 'bin', 'conveyor', 'sizer-band', 'camera-box', 'equipment', 'comp', 'peach-top'].some(className => element.classList.contains(className))) {
        element.classList.remove('stopped');
        element.classList.add('operational');
      }
      if (element.dataset.id) {
        if (!useLocal) {
          localState[element.dataset.id] = {
            status: row.status,
            line: row.line === 'Blueline' ? inferLine(element) : (row.line || config.line),
            fault: row.fault || '',
            startedAt: row.started_at,
            completedAt: row.completed_at || '',
            durationMs: Number(row.duration_minutes || 0) * 60000,
            syncPending: false
          };
        }
      }
    });
    window.packhouseApplyingSharedMaintenance = true;
    try { localStorage.setItem(config.key, JSON.stringify(localState)); }
    finally { window.packhouseApplyingSharedMaintenance = false; }
    const total = document.querySelectorAll('[data-id]').length;
    const operational = document.querySelectorAll('[data-id].operational').length;
    const stopped = document.querySelectorAll('[data-id].stopped').length;
    const lotEnd = document.querySelectorAll('[data-id].lot-end').length;
    if (document.getElementById('totalCount')) document.getElementById('totalCount').textContent = total;
    if (document.getElementById('opCount')) document.getElementById('opCount').textContent = operational;
    if (document.getElementById('maintCount')) document.getElementById('maintCount').textContent = total - operational - stopped - lotEnd;
    if (document.getElementById('stoppedCount')) document.getElementById('stoppedCount').textContent = stopped;
    if (document.getElementById('lotEndCount')) document.getElementById('lotEndCount').textContent = lotEnd;
  };

  const bulkFaults = ['Full tables stopped', 'Lot End'];

  const validTime = value => {
    const time = new Date(value || 0).getTime();
    return Number.isFinite(time) && time > 0 ? time : null;
  };

  const isoTime = time => new Date(time).toISOString();

  const earliestTime = (values, fallback) => {
    const times = values.map(validTime).filter(Boolean);
    return times.length ? Math.min(...times) : fallback;
  };

  const latestTime = (values, fallback) => {
    const times = values.map(validTime).filter(Boolean);
    return times.length ? Math.max(...times) : fallback;
  };

  // Bulk stoppages are one event for the whole group. Keep every component on
  // the same clock so duration and wage cost cannot drift per component.
  const normalizeBulkTiming = (previousState, nextState) => {
    const now = Date.now();

    bulkFaults.forEach(fault => {
      const previousActive = Object.values(previousState || {})
        .filter(item => item?.status === 'maintenance' && item.fault === fault);
      const entries = Object.values(nextState || {})
        .filter(item => item?.fault === fault);
      const active = entries.filter(item => item.status === 'maintenance');
      const completed = entries.filter(item => item.status !== 'maintenance' && (item.startedAt || item.completedAt));
      if (!entries.length) return;

      const previousActiveCount = previousActive.length;
      const activeGroupWasReduced = previousActiveCount > 0 && active.length < previousActiveCount;

      if (activeGroupWasReduced) {
        const startedAt = earliestTime(
          [...previousActive, ...entries].map(item => item.startedAt),
          now
        );
        const completedAt = latestTime(
          entries.map(item => item.completedAt),
          now
        );
        const durationMs = Math.max(0, completedAt - startedAt);
        entries.forEach(item => {
          item.status = 'operational';
          item.startedAt = isoTime(startedAt);
          item.completedAt = isoTime(completedAt);
          item.durationMs = durationMs;
        });
        return;
      }

      if (active.length) {
        const startedAt = earliestTime(active.map(item => item.startedAt), now);
        active.forEach(item => {
          item.startedAt = isoTime(startedAt);
          item.completedAt = '';
          item.durationMs = 0;
        });
        return;
      }

      if (completed.length) {
        const startedAt = earliestTime(completed.map(item => item.startedAt), now);
        const completedAt = latestTime(completed.map(item => item.completedAt), now);
        const durationMs = Math.max(0, completedAt - startedAt);
        completed.forEach(item => {
          item.startedAt = isoTime(startedAt);
          item.completedAt = isoTime(completedAt);
          item.durationMs = durationMs;
        });
      }
    });
  };

  const renderLocalState = state => {
    const pageApply = window.applyState || window.applyMaintenanceState || window.apply;
    if (typeof pageApply === 'function') {
      Object.entries(state || {}).forEach(([id, item]) => pageApply(id, item));
      return;
    }
    Object.entries(state || {}).forEach(([id, item]) => {
      document.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach(element => {
        const underMaintenance = item?.status === 'maintenance';
        element.classList.toggle('maintenance', underMaintenance);
        element.classList.toggle('stopped', underMaintenance && item.fault === fullStopFault);
        element.classList.toggle('lot-end', underMaintenance && item.fault === lotEndFault);
        if (underMaintenance) element.classList.remove('operational');
        else element.classList.add('operational');
      });
    });
  };

  const closeSupersededBulkRows = async (supabase, completedRows) => {
    const completions = completedRows
      .filter(row => row.status === 'operational'
        && bulkFaults.includes(row.fault)
        && row.component
        && row.completed_at)
      .reduce((latest, row) => {
        const current = latest.get(row.component);
        if (!current || new Date(row.completed_at) > new Date(current.completed_at)) latest.set(row.component, row);
        return latest;
      }, new Map());
    if (!completions.size) return;

    const { data: activeRows, error } = await supabase
      .from('maintenance_history')
      .select('id,component,started_at')
      .eq('equipment', config.equipment)
      .eq('status', 'maintenance')
      .in('fault', bulkFaults)
      .in('component', [...completions.keys()]);
    if (error) throw error;

    const updates = [];
    (activeRows || []).forEach(activeRow => {
      const completion = completions.get(activeRow.component);
      if (!completion) return;
      const completionStart = new Date(completion.started_at).getTime();
      const completedAt = completion.completed_at;
      const completedTime = new Date(completedAt).getTime();
      const durationMinutes = Number.isFinite(completionStart) && Number.isFinite(completedTime)
        ? Math.max(0, Math.floor((completedTime - completionStart) / 60000))
        : 0;
      updates.push(supabase
        .from('maintenance_history')
        .update({ status: 'operational', completed_at: completedAt, duration_minutes: durationMinutes })
        .eq('id', activeRow.id));
    });
    if (updates.length) await Promise.all(updates);
  };

  let syncInFlight = null;
  const sync = async (changedIds = []) => {
    if (syncInFlight) return syncInFlight;
    syncInFlight = (async () => {
    try {
      const supabase = await window.packhouseSupabaseReady;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const state = readState();
      const idsToSync = changedIds.length
        ? changedIds
        : Object.entries(state).filter(([, item]) => item?.syncPending).map(([id]) => id);
      const rows = idsToSync.map(id => [id, state[id]]).filter(([, item]) => item && (item.startedAt || item.completedAt)).map(([id, item]) => {
        const element = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
        const component = element?.dataset.name || element?.textContent.trim() || id;
        const durationMs = Number(item.durationMs) || (item.status === 'maintenance' ? Date.now() - new Date(item.startedAt).getTime() : 0);
        return {
          event_key: `${config.key}:${id}:${item.startedAt || item.completedAt || 'evt'}`,
          line: item.line || config.line,
          equipment: config.equipment,
          component,
          status: item.status === 'maintenance' ? 'maintenance' : 'operational',
          fault: item.fault || null,
          started_at: item.startedAt || item.completedAt || new Date().toISOString(),
          completed_at: item.completedAt || null,
          duration_minutes: Math.max(0, Math.floor(durationMs / 60000)),
          reported_by: user.id
        };
      });
      const localCompletionRows = Object.entries(state).map(([id, item]) => {
        const element = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
        return {
          component: element?.dataset.name || item?.name || id,
          status: item?.status === 'maintenance' ? 'maintenance' : 'operational',
          fault: item?.fault || '',
          started_at: item?.startedAt || '',
          completed_at: item?.completedAt || null,
        };
      });
      if (rows.length) {
        const { error } = await supabase
          .from('maintenance_history')
          .upsert(rows, { onConflict: 'event_key' });
        if (error) throw error;
        const currentState = readState();
        idsToSync.forEach(id => {
          if (currentState[id] && currentState[id].status === state[id]?.status && currentState[id].completedAt === state[id]?.completedAt) {
            currentState[id].syncPending = false;
          }
        });
        window.packhouseApplyingSharedMaintenance = true;
        try { localStorage.setItem(config.key, JSON.stringify(currentState)); }
        finally { window.packhouseApplyingSharedMaintenance = false; }
      }
      await closeSupersededBulkRows(supabase, [...rows, ...localCompletionRows]);
      await applySharedState(supabase);
      window.dispatchEvent(new CustomEvent('packhouseMaintenanceSynced', { detail: { key: config.key } }));
    } catch (error) {
      console.warn('Maintenance history sync unavailable.', error);
    }
    })();
    try {
      await syncInFlight;
    } finally {
      syncInFlight = null;
    }
  };

  sync();
  window.setInterval(sync, 3000);
  const originalSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function(key, value) {
    let valueToStore = value;
    if (key === config.key && !window.packhouseApplyingSharedMaintenance) {
      try {
        const previous = readState();
        const next = JSON.parse(value);
        normalizeBulkTiming(previous, next);
        const changedIds = [];
        Object.entries(next).forEach(([id, item]) => {
          const changed = JSON.stringify(item) !== JSON.stringify(previous[id]);
          if (!changed) return;
          if (item?.status === 'maintenance' && (!item.line || item.line === 'Blueline')) {
            const element = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
            item.line = pendingSelectedLine || inferLine(element);
          }
          item.syncPending = true;
          changedIds.push(id);
        });
        valueToStore = JSON.stringify(next);
        window.setTimeout(() => sync(changedIds).catch(error => console.warn('Maintenance save unavailable.', error)), 50);
      } catch {}
    }
    originalSetItem.call(this, key, valueToStore);
    if (key === config.key && !window.packhouseApplyingSharedMaintenance) {
      try { renderLocalState(JSON.parse(valueToStore)); } catch {}
      window.dispatchEvent(new CustomEvent('packhouseMaintenanceUpdated', { detail: { key, value: valueToStore } }));
    }
  };
  window.packhouseMaintenanceSync = sync;
})();
