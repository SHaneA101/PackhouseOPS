(() => {
  const MODULE_ID = 'maintenance';

  function readLocalRecords(storageKey) {
    try {
      const records = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(records) ? records : [];
    } catch (error) {
      console.error(`Could not read local ${storageKey} records:`, error);
      return [];
    }
  }

  function cacheRecords(storageKey, records) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(records));
    } catch (error) {
      console.error(`Could not cache ${storageKey} records locally:`, error);
    }
  }

  async function getClientAndUser() {
    if (!window.packhouseSupabaseReady) throw new Error('Supabase is not configured on this page.');
    const client = await window.packhouseSupabaseReady;
    const { data, error } = await client.auth.getUser();
    if (error) throw new Error(`Could not verify the signed-in user: ${error.message}`);
    if (!data.user) throw new Error('Sign in before accessing maintenance records.');
    return { client, user: data.user };
  }

  async function save(stateKey, storageKey, records) {
    const { client, user } = await getClientAndUser();
    const { error } = await client
      .from('app_state')
      .upsert({
        module_id: MODULE_ID,
        state_key: stateKey,
        payload: { records },
        updated_by: user.id,
      }, { onConflict: 'module_id,state_key' });

    if (error) throw new Error(`Could not save maintenance records to Supabase: ${error.message}`);
    cacheRecords(storageKey, records);
  }

  async function load(stateKey, storageKey) {
    const { client } = await getClientAndUser();
    const { data, error } = await client
      .from('app_state')
      .select('payload')
      .eq('module_id', MODULE_ID)
      .eq('state_key', stateKey)
      .maybeSingle();

    if (error) throw new Error(`Could not load maintenance history from Supabase: ${error.message}`);

    const remoteRecords = Array.isArray(data?.payload?.records) ? data.payload.records : [];
    const localRecords = readLocalRecords(storageKey);
    const remoteIds = new Set(remoteRecords.map(record => String(record.id)));
    const localOnly = localRecords.filter(record => !remoteIds.has(String(record.id)));
    const records = [...localOnly, ...remoteRecords];

    if (localOnly.length) {
      try {
        await save(stateKey, storageKey, records);
      } catch (migrationError) {
        console.error(`Could not migrate ${storageKey} history to Supabase:`, migrationError);
        cacheRecords(storageKey, records);
        return {
          records,
          warning: `Some history is only available in this browser because it could not be uploaded to Supabase: ${migrationError.message}`,
        };
      }
    } else {
      cacheRecords(storageKey, records);
    }

    return { records, warning: '' };
  }

  window.maintenanceRecords = { load, save };
})();
