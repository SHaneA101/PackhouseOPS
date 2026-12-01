// Shared Supabase session and module access guard.
(async () => {
  const pageModules = {
    'index.html': 'dashboard',
    'packing-material.html': 'packing_material',
    'diesel-dashboard.html': 'fuel',
    'qc.html': 'qc',
    'system.html': 'dashboard',
    'history.html': 'history',
    'farmerdashboard.html': 'farmers',
    'reports.html': 'communications',
    'blueline-sizer.html': 'maintenance',
    'maf-rhoda-sizer-greenline.html': 'maintenance',
    'blueline-infeed.html': 'maintenance',
    'greenline-infeed.html': 'maintenance',
    'maintenance-history.html': 'maintenance'
  };

  const page = location.pathname.split('/').pop().toLowerCase() || 'index.html';
  const moduleName = pageModules[page];
  if (!moduleName || page === 'login.html' || page === 'register.html') return;

  const moduleForLink = (href) => {
    if (!href || href.startsWith('#')) return null;
    const target = href.split('/').pop().split('?')[0].toLowerCase();
    return pageModules[target] || null;
  };

  const applyNavigationVisibility = async (supabase) => {
    document.querySelectorAll('.nav-dropdown').forEach((dropdown) => {
      const toggle = dropdown.querySelector('.nav-dropdown-toggle');
      const label = toggle?.textContent?.toLowerCase() || '';
      if (!label.includes('maintenance') || dropdown.querySelector('a[href="maintenance-history.html"]')) return;
      const submenu = dropdown.querySelector('.nav-submenu');
      if (!submenu) return;
      const item = document.createElement('li');
      item.innerHTML = '<a class="nav-sub-link" href="maintenance-history.html">• Maintenance History</a>';
      submenu.appendChild(item);
    });

    if (page === 'farmerdashboard.html') {
      const sidebar = document.querySelector('.sidebar');
      const historyLink = sidebar?.querySelector('a[href="history.html"]');
      if (sidebar && historyLink && !sidebar.querySelector('a[href="reports.html"]')) {
        const communicationsLink = document.createElement('a');
        communicationsLink.className = 'nav-link';
        communicationsLink.href = 'reports.html';
        communicationsLink.textContent = '◌ Communications';
        sidebar.insertBefore(communicationsLink, historyLink);
      }
    }

    if (!document.getElementById('logoutButton')) {
      const logoutButton = document.createElement('button');
      logoutButton.id = 'packhouseLogoutButton';
      logoutButton.className = 'logout-button';
      logoutButton.type = 'button';
      logoutButton.textContent = 'Log out';
      logoutButton.title = 'Log out of Packhouse OPS';
      Object.assign(logoutButton.style, {
        background: 'transparent',
        border: '1px solid #ff647c',
        borderRadius: '6px',
        color: '#ff8da0',
        padding: '8px 11px',
        cursor: 'pointer',
        fontSize: '.78rem',
        lineHeight: '1.2',
        fontFamily: 'inherit',
        boxSizing: 'border-box',
        marginLeft: '10px',
        alignSelf: 'center',
        verticalAlign: 'middle',
        whiteSpace: 'nowrap'
      });
      logoutButton.addEventListener('click', async () => {
        await supabase.auth.signOut();
        localStorage.removeItem('packhouseSession');
        location.replace('login.html');
      });
      const topBar = document.querySelector('.topbar, .top');
      const headerHost = document.querySelector('.page-header .header-actions, .page-header > div:last-child, .header-actions, .page-header');
      const host = topBar || headerHost;
      if (host) {
        host.appendChild(logoutButton);
      } else {
        Object.assign(logoutButton.style, { position: 'fixed', top: '18px', right: '20px', zIndex: '100' });
        document.body.appendChild(logoutButton);
      }
    }

    const links = Array.from(document.querySelectorAll('a[href]'));
    const modules = [...new Set(links.map((link) => moduleForLink(link.getAttribute('href'))).filter(Boolean))];
    const permissionResults = await Promise.all(modules.map(async (name) => {
      const { data, error } = await supabase.rpc('has_permission', {
        required_module: name,
        required_action: 'view'
      });
      return [name, !error && data === true];
    }));
    const allowed = Object.fromEntries(permissionResults);

    links.forEach((link) => {
      const linkedModule = moduleForLink(link.getAttribute('href'));
      if (linkedModule && !allowed[linkedModule]) link.style.display = 'none';
    });

    document.querySelectorAll('.nav-dropdown').forEach((dropdown) => {
      const visibleLinks = [...dropdown.querySelectorAll('a[href]')].some((link) => link.style.display !== 'none');
      if (!visibleLinks) dropdown.style.display = 'none';
    });

    // Line selectors and dashboard-only shortcuts are not useful to Carton Store roles.
    if (!allowed.dashboard) {
      document.querySelectorAll('.line-nav, [data-line], a[href="#cupfill"], a[href="#trend"]').forEach((element) => {
        element.style.display = 'none';
      });
    }
  };

  try {
    const supabase = await window.packhouseSupabaseReady;
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      localStorage.removeItem('packhouseSession');
      location.replace('login.html');
      return;
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => applyNavigationVisibility(supabase), { once: true });
    } else {
      applyNavigationVisibility(supabase);
    }
    import('./chat-notifications.js').catch((notificationError) => {
      console.warn('Chat notifications unavailable.', notificationError);
    });
    import('./maintenance-sync.js').catch((syncError) => {
      console.warn('Maintenance history sync unavailable.', syncError);
    });
    import('./state-sync.js').catch((stateError) => {
      console.warn('Packing Material/Fuel sync unavailable.', stateError);
    });

    const { data: allowed, error } = await supabase.rpc('has_permission', {
      required_module: moduleName,
      required_action: 'view'
    });

    if (error || !allowed) {
      // Carton Store roles have access to these two operational screens only.
      if (moduleName !== 'packing_material' && moduleName !== 'fuel') {
        location.replace('packing-material.html');
      } else {
        document.documentElement.classList.add('access-denied');
      }
    }
  } catch (error) {
    console.error('Could not verify Packhouse OPS access.', error);
    document.documentElement.classList.add('access-check-failed');
  }
})();
