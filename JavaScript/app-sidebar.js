(() => {
  function initializeMobileSidebar() {
    const app = document.querySelector('.app');
    const sidebar = app?.querySelector(':scope > .sidebar');
    if (!app || !sidebar) return;

    const header = app.querySelector('main header, .content header, .page-header, .topbar, header');
    if (!header) return;

    if (!sidebar.id) sidebar.id = 'appSidebar';

    let closeButton = sidebar.querySelector('.app-sidebar-close');
    if (!closeButton) {
      closeButton = document.createElement('button');
      closeButton.className = 'app-sidebar-close';
      closeButton.type = 'button';
      closeButton.textContent = 'Close navigation  ×';
      closeButton.setAttribute('aria-label', 'Close navigation');
      sidebar.prepend(closeButton);
    }

    let toggle = header.querySelector('.app-sidebar-toggle, #menuButton, #menu');
    if (!toggle) {
      toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.textContent = '☰';
      toggle.setAttribute('aria-label', 'Open navigation');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-controls', sidebar.id);
      header.prepend(toggle);
    }
    toggle.classList.add('app-sidebar-toggle');
    toggle.setAttribute('aria-controls', sidebar.id);
    toggle.setAttribute('aria-expanded', 'false');

    let backdrop = document.querySelector('.app-sidebar-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('button');
      backdrop.className = 'app-sidebar-backdrop';
      backdrop.type = 'button';
      backdrop.setAttribute('aria-label', 'Close navigation');
      app.after(backdrop);
    }

    const closeSidebar = () => {
      sidebar.classList.remove('open');
      backdrop.classList.remove('visible');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Open navigation');
      toggle.textContent = '☰';
    };

    toggle.addEventListener('click', () => {
      const isOpen = sidebar.classList.toggle('open');
      backdrop.classList.toggle('visible', isOpen);
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
      toggle.textContent = isOpen ? '×' : '☰';
    });

    backdrop.addEventListener('click', closeSidebar);
    closeButton.addEventListener('click', () => {
      closeSidebar();
      toggle.focus();
    });
    sidebar.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeSidebar);
    });
    sidebar.addEventListener('click', (event) => {
      if (event.target.closest('[data-view]')) closeSidebar();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && sidebar.classList.contains('open')) {
        closeSidebar();
        toggle.focus();
      }
    });

    window.matchMedia('(min-width: 901px)').addEventListener('change', (event) => {
      if (event.matches) closeSidebar();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeMobileSidebar, { once: true });
  } else {
    initializeMobileSidebar();
  }
})();
