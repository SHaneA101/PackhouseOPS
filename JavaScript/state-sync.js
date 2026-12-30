(() => {
  const AUTO_REFRESH_ENABLED = true; // Set to true to allow automatic page reloads when shared state changes.
  const page = location.pathname.split('/').pop().toLowerCase();
  const config = page === 'packing-material.html'
    ? { module: 'packing_material', keys: ['packingMaterialStock', 'packingMaterialUsageLog', 'packingMaterialWastageLog', 'packingMaterialRefundableWasteLog', 'packingMaterialSalesLog'] }
    : page === 'diesel-dashboard.html'
      ? { module: 'fuel', keys: ['packhouseFuelDashboard'] }
      : page === 'qc.html'
        ? { module: 'qc', keys: ['packhouseQcResults'] }
        : page === 'system.html'
          ? { module: 'dashboard', keys: ['packhouseHalfPalletSetups'] }
      : null;
  if (!config) return;

  const readLocal = () => Object.fromEntries(config.keys.map(key => {
    try { return [key, JSON.parse(localStorage.getItem(key) || 'null')]; } catch { return [key, null]; }
  }));
  const signature = value => JSON.stringify(value ?? null);

  const refresh = () => {
    if (config.module === 'qc') {
      window.renderTable?.();
      document.getElementById('chartGroup')?.dispatchEvent(new Event('change'));
    } else if (AUTO_REFRESH_ENABLED) location.reload();
  };

  const syncState = async () => {
    const supabase = await window.packhouseSupabaseReady;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const local = readLocal();
    const { data: remoteRows, error } = await supabase.from('app_state').select('state_key,payload,updated_at').eq('module_id', config.module);
    if (error) throw error;
    const remote = Object.fromEntries((remoteRows || []).map(row => [row.state_key, row.payload]));
    const snapshotKey = `packhouseStateSnapshot:${config.module}`;
    let snapshot = null;
    try { snapshot = JSON.parse(sessionStorage.getItem(snapshotKey) || 'null'); } catch { snapshot = null; }

    if (!snapshot) {
      if (remoteRows?.length) {
        config.keys.forEach(key => { if (remote[key] !== undefined) localStorage.setItem(key, JSON.stringify(remote[key])); });
        sessionStorage.setItem(snapshotKey, JSON.stringify(remote));
        refresh();
        return;
      }
      sessionStorage.setItem(snapshotKey, JSON.stringify(local));
      snapshot = local;
    }

    const localChanged = config.keys.some(key => signature(local[key]) !== signature(snapshot[key]));
    const remoteChanged = config.keys.some(key => remote[key] !== undefined && signature(remote[key]) !== signature(snapshot[key]));
    if (remoteChanged && !localChanged) {
      config.keys.forEach(key => { if (remote[key] !== undefined) localStorage.setItem(key, JSON.stringify(remote[key])); });
      sessionStorage.setItem(snapshotKey, JSON.stringify(remote));
      refresh();
      return;
    }

    if (config.module === 'qc' && !localChanged && remoteRows?.length) return;
    const rows = config.keys.filter(key => local[key] !== null).map(key => ({
      module_id: config.module,
      state_key: key,
      payload: local[key],
      updated_by: user.id
    }));
    if (rows.length) {
      const { error: saveError } = await supabase.from('app_state').upsert(rows, { onConflict: 'module_id,state_key' });
      if (saveError) throw saveError;
      sessionStorage.setItem(snapshotKey, JSON.stringify(local));
    }
  };

  // Serialize polling with sheet commits so an older poll cannot undo a save.
  let pending = Promise.resolve();
  const enqueue = task => {
    const next = pending.then(task);
    pending = next.catch(() => {});
    return next;
  };
  if (config.module === 'qc') {
    window.commitQcSheet = result => enqueue(async () => {
      await syncState();
      const client = await window.packhouseSupabaseReady;
      const { data, error } = await client.rpc('save_qc_sheet', { result });
      if (error) throw error;
      if (!Array.isArray(data) || !data.some(row => row.id === result.id)) {
        throw new Error('Supabase did not confirm this result.');
      }
      const key = config.keys[0];
      localStorage.setItem(key, JSON.stringify(data));
      sessionStorage.setItem('packhouseStateSnapshot:qc', JSON.stringify({ [key]: data }));
      refresh();
    });
  }
  const sync = () => config.module === 'qc' ? enqueue(syncState) : syncState();
  const start = () => {
    sync().catch(error => console.warn('Shared app state sync unavailable.', error));
    window.setInterval(() => sync().catch(error => console.warn('Shared app state sync unavailable.', error)), 5000);
  };
  window.packhouseSyncNow = sync;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
