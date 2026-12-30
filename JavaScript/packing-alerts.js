(async () => {
  const destination = new URL('../Pages/packing-instruction.html', document.currentScript.src);
  const client = await window.packhouseSupabaseReady;
  const { data: { session } } = await client.auth.getSession();
  if (!session) return;
  const { data: restricted, error } = await client.rpc('has_role', { required_role: 'maintenance_reports' });
  if (error || restricted !== false) return;

  const key = 'packingUploadsSeen:' + session.user.id;
  const seen = new Set();
  function readSeen() {
    try {
      const ids = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(ids)) ids.forEach(id => seen.add(id));
    } catch { /* Keep dismissals in memory when browser storage is disabled. */ }
  }
  readSeen();
  let uploads = [];
  const host = document.createElement('div');
  host.id = 'packingUploadAlert';
  const panel = host.attachShadow({ mode: 'open' });
  panel.innerHTML = `
    <style>
      :host{position:fixed;right:16px;bottom:82px;z-index:2000;width:min(365px,calc(100vw - 32px));font:15px/1.4 "Segoe UI",sans-serif;color:#000;text-align:left}
      section{background:white;border:1px solid #accabc;border-left:6px solid #17664d;box-shadow:0 6px 28px #0003;border-radius:12px;padding:16px 42px 16px 18px}
      p{margin:4px 0 12px;overflow-wrap:anywhere;max-height:6em;overflow:auto}
      button{color:black;background:#f4b669;border:none;border-radius:6px;padding:10px 15px;cursor:pointer;font:600 14px "Segoe UI",sans-serif}
      #close{position:absolute;right:5px;top:4px;background:transparent;font-size:21px;padding:5px 10px}
      @media(prefers-reduced-motion:no-preference){section{animation:appear .25s ease-out}@keyframes appear{from{opacity:0;transform:translateY(12px)}}}
    </style>
    <section aria-label="Packing instructions">
      <div role="status"><strong>New packing instruction uploaded</strong><p></p></div>
      <button type="button" id="open">Take me there</button>
      <button type="button" id="close" aria-label="Dismiss notification">&times;</button>
    </section>`;
  function render() {
    const next = uploads.find(item => item?.id && !seen.has(item.id));
    if (!next) return host.remove();
    if (host.isConnected && host.dataset.id === next.id) return;
    host.dataset.id = next.id;
    panel.querySelector('p').textContent = next.name;
    document.body.append(host);
  }
  function dismiss() {
    readSeen();
    seen.add(host.dataset.id);
    try { localStorage.setItem(key, JSON.stringify([...seen])); } catch {}
    host.remove();
    render();
  }
  panel.getElementById('close').onclick = dismiss;
  panel.getElementById('open').onclick = () => {
    const id = host.dataset.id;
    dismiss();
    if (window.openPackingUpload?.(id)) return;
    destination.searchParams.set('instruction', id);
    // Keep local edits intact if a remote upload arrived during editing.
    if (window.openPackingUpload) window.open(destination.href, '_blank', 'noopener');
    else location.assign(destination.href);
  };
  window.addEventListener('storage', event => {
    if (event.key === key) { readSeen(); render(); }
  });
  if (window.openPackingUpload) {
    // The instructions page already polls the shared row.
    const update = () => { uploads = window.packingUploads || []; render(); };
    window.addEventListener('packing-uploads', update);
    update();
    return;
  }
  let checking = false;
  async function check() {
    if (document.hidden || checking) return;
    checking = true;
    try {
      const { data, error } = await client.from('app_state')
        .select('uploads:payload->uploads')
        .eq('module_id', 'dashboard').eq('state_key', 'packingInstructions').maybeSingle();
      if (error) return;
      uploads = Array.isArray(data?.uploads) ? data.uploads : [];
      render();
    } catch { /* Retry on the next visible poll. */ }
    finally { checking = false; }
  }
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', () => { readSeen(); render(); check(); });
  setInterval(check, 15000);
  check();
})().catch(error => console.warn('Packing alerts unavailable.', error.message));
