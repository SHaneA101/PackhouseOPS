function initializePackhouseNavigation() {
  const sidebar = document.querySelector('.app-shell > .sidebar');
  const topbar = document.querySelector('.main-content > .topbar');
  if (!sidebar || !topbar) return;

  let toggle = document.getElementById('dashboardMenuToggle');
  if (!toggle) {
    toggle = document.createElement('button');
    toggle.className = 'menu-button';
    toggle.id = 'dashboardMenuToggle';
    toggle.type = 'button';
    toggle.setAttribute('aria-label', 'Open navigation');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'dashboardSidebar');
    toggle.textContent = '☰';
    sidebar.id = 'dashboardSidebar';
    topbar.prepend(toggle);
  }

  let backdrop = document.getElementById('sidebarBackdrop');
  if (!backdrop) {
    backdrop = document.createElement('button');
    backdrop.className = 'sidebar-backdrop';
    backdrop.id = 'sidebarBackdrop';
    backdrop.type = 'button';
    backdrop.setAttribute('aria-label', 'Close navigation');
    document.querySelector('.app-shell').after(backdrop);
  }

  const closeNavigation = () => {
    sidebar.classList.remove('open');
    backdrop.classList.remove('visible');
    toggle.setAttribute('aria-expanded', 'false');
  };

  toggle.addEventListener('click', () => {
    const isOpen = sidebar.classList.toggle('open');
    backdrop.classList.toggle('visible', isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
  });
  backdrop.addEventListener('click', closeNavigation);
  sidebar.querySelectorAll('a').forEach(link => link.addEventListener('click', closeNavigation));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && sidebar.classList.contains('open')) closeNavigation();
  });
}

initializePackhouseNavigation();
