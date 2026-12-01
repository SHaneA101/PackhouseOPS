function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

async function getSupabaseClient() {
  if (!window.supabase) await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2');
  if (!window.packhouseSupabaseReady) await loadScript('../JavaScript/supabase-config.js');
  await window.packhouseSupabaseReady;
  return window.packhouseSupabase;
}

function renderSignedInUser(user) {
  const userCard = document.querySelector('.user-card');
  const userName = document.querySelector('[data-auth-name]') || userCard?.querySelector('b');
  const userEmail = document.querySelector('[data-auth-email]') || userCard?.querySelector('small');
  const userAvatar = document.querySelector('[data-auth-avatar]') || userCard?.querySelector('.avatar');
  const metadata = user.user_metadata || {};
  const name = metadata.full_name || metadata.name || metadata.display_name ||
    [metadata.first_name, metadata.last_name].filter(Boolean).join(' ') || user.email || 'User';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  if (userName) userName.textContent = name;
  if (userEmail) userEmail.textContent = user.email || '';
  if (userAvatar) userAvatar.textContent = initials || 'U';

  const firstName = name.split(/\s+/)[0];
  const greeting = document.getElementById('dashboardGreeting');
  if (greeting) greeting.textContent = `Good day, ${firstName}`;
}

async function initializeDashboardUser() {
  const supabase = await getSupabaseClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    window.location.href = '../Pages/login.html';
    return;
  }

  renderSignedInUser(user);
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || !session?.user) {
      window.location.href = '../Pages/login.html';
      return;
    }
    renderSignedInUser(session.user);
  });
}

initializeDashboardUser().catch(error => {
  console.error('Could not load the signed-in user:', error);
});
