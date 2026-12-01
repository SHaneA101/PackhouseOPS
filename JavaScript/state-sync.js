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
        if (AUTO_REFRESH_ENABLED) location.reload();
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
      if (AUTO_REFRESH_ENABLED) location.reload();
      return;
    }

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

  const start = () => {
    syncState().catch(error => console.warn('Shared app state sync unavailable.', error));
    window.setInterval(() => syncState().catch(error => console.warn('Shared app state sync unavailable.', error)), 5000);
  };
  window.packhouseSyncNow = syncState;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
