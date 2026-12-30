(() => {
  const root = document.documentElement
  root.dataset.screen = location.pathname.split('/').pop().replace('.html', '') || 'index'
  const iconPaths = {
    settings: '<circle cx="7" cy="7" r="3"/><circle cx="16" cy="17" r="3"/><path d="M2 7h2m6 0h12M2 17h11m6 0h3"/>',
    scan: '<path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M2 12h20"/><circle cx="12" cy="12" r="4"/>',
    dashboard: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
    quality: '<path d="M12 3 20 6v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-3Z"/><path d="m8.5 12 2.2 2.2 4.8-4.8"/>',
    instruction: '<path d="M7 3h8l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M15 3v5h5M9 13h6M9 17h6"/>',
    package: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 8 9 5 9-5M3 8v9l9 5 9-5V8M12 13v9"/>',
    fruit: '<path d="M12 8c-5-4-10 0-8 6 1 4 4 7 8 7s7-3 8-7c2-6-3-10-8-6Z"/><path d="M12 8c0-3 2-5 5-5M12 8c-2-2-4-3-6-2"/>',
    leaf: '<path d="M20 4C10 4 5 8 5 14a6 6 0 0 0 6 6c6 0 9-6 9-16Z"/><path d="M4 21c3-5 7-8 13-11"/>',
    maintenance: '<path d="M14 6a5 5 0 0 0-6.5 6.5L3 17l4 4 4.5-4.5A5 5 0 0 0 18 10l-3 3-4-4 3-3Z"/>',
    people: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M3 21h14M7 7h6v5H7zM16 8h2l2 3v6a2 2 0 0 1-4 0"/>',
    history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M4 4v4h4"/>',
    chart: '<path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 6-7"/>',
    download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v4h16v-4"/>',
    logout: '<path d="M10 17l5-5-5-5M15 12H3M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
    grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  }

  function applyTheme(theme) {
    const selected = theme === 'dark' ? 'dark' : 'light'
    root.dataset.theme = selected
    try {
      localStorage.setItem('packhouseTheme', selected)
    } catch (error) {
      console.warn('Unable to save the selected appearance:', error)
    }

    for (const button of document.querySelectorAll('.app-theme-toggle')) {
      const nextTheme = selected === 'dark' ? 'light' : 'dark'
      button.setAttribute('aria-label', `Switch to ${nextTheme} appearance`)
      button.title = `Switch to ${nextTheme} appearance`
      button.querySelector('[data-theme-label]').textContent = `Use ${nextTheme} theme`
      button.querySelector('svg').innerHTML = selected === 'dark'
        ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>'
        : '<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5 8.5 8.5 0 1 0 20.5 14.5Z"/>'
    }

    if (window.Chart) {
      const colors = selected === 'dark'
        ? { text: '#a2afa5', grid: '#34443a' }
        : { text: '#65736a', grid: '#dce3d8' }
      Chart.defaults.color = colors.text
      Chart.defaults.borderColor = colors.grid
      for (const canvas of document.querySelectorAll('canvas')) {
        const chart = Chart.getChart(canvas)
        if (chart) chart.update('none')
      }
    }
  }

  function iconFor(element) {
    const href = element.getAttribute('href') || element.dataset.href || ''
    const label = element.textContent.toLowerCase()
    if (href.includes('system') || label.includes('settings')) return 'settings'
    if (href.includes('fruit-intelligence') || href.includes('orphea')) return 'scan'
    if (href.includes('packers')) return 'people'
    if (href.includes('qc') || /\bquality\b|\bqc\b/.test(label)) return 'quality'
    if (href.includes('instruction') || label.includes('instruction')) return 'instruction'
    if (href.includes('packing-material') || href.includes('carton-waste') || label.includes('stock')) return 'package'
    if (href.includes('packer-dashboard') || label.includes('fruit intelligence')) return 'fruit'
    if (href.includes('degreen') || label.includes('degreen')) return 'leaf'
    if (href.includes('farmer') || label.includes('farmer')) return 'leaf'
    if (href.includes('maintenance') || href.includes('line-check') || href.includes('line-fault') || href.includes('sizer') || href.includes('infeed') || label.includes('maintenance') || label.includes('fault') || label.includes('line check')) return 'maintenance'
    if (href.includes('diesel') || label.includes('fuel')) return 'fuel'
    if (href.includes('workforce') || label.includes('staff') || label.includes('people')) return 'people'
    if (href.includes('history') || label.includes('history')) return 'history'
    if (href.includes('report') || href.includes('run') || label.includes('production')) return 'chart'
    if (href.includes('index') || href === '#dashboard' || label.includes('dashboard')) return 'dashboard'
    if (label.includes('export')) return 'download'
    if (label.includes('logout') || label.includes('log out')) return 'logout'
    return 'grid'
  }

  function cleanLeadingIconText(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      if (!node.nodeValue.trim()) continue
      node.nodeValue = node.nodeValue.replace(
        /^[\s\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\u25A0-\u25FF♧☰›•]+/u,
        '',
      )
      break
    }
  }

  function addNavIcons() {
    const selectors = [
      '.sidebar .nav-link',
      '.sidebar .nav-dropdown-toggle',
      '.sidebar .nav-sub-link',
      '.sidebar .line-button',
      '.sidebar a',
      '.sidebar button',
    ].join(',')

    for (const item of new Set(document.querySelectorAll(selectors))) {
      if (
        item.classList.contains('app-sidebar-close')
        || item.classList.contains('app-sidebar-toggle')
        || item.classList.contains('brand')
        || item.closest('.sidebar-bottom')
      ) continue
      const holder = item.matches('.nav-dropdown-toggle')
        ? item.querySelector('span:not(.caret)') || item
        : item
      if (holder.querySelector(':scope > .app-nav-icon')) continue

      holder.querySelectorAll(':scope > .nav-icon, :scope > svg.bi').forEach(icon => icon.remove())
      cleanLeadingIconText(holder)
      const icon = document.createElement('span')
      icon.className = 'app-nav-icon'
      icon.setAttribute('aria-hidden', 'true')
      icon.innerHTML = `<svg viewBox="0 0 24 24">${iconPaths[iconFor(item)]}</svg>`
      holder.prepend(icon)
    }
  }

  function markCurrentNavigation() {
    const currentPath = window.location.pathname === '/'
      ? '/Pages/index.html'
      : window.location.pathname
    for (const link of document.querySelectorAll('.sidebar a[href]')) {
      const target = new URL(link.href, window.location.href)
      const isCurrent = target.origin === window.location.origin
        && target.pathname === currentPath
        && (!target.hash
          || target.hash === window.location.hash
          || (target.hash === '#dashboard' && currentPath.endsWith('/Pages/index.html')))
      link.classList.toggle('active', isCurrent)
      if (isCurrent) {
        link.setAttribute('aria-current', 'page')
        const dropdown = link.closest('.nav-dropdown')
        if (dropdown) {
          dropdown.classList.add('open')
          const toggle = dropdown.querySelector('.nav-dropdown-toggle')
          toggle?.classList.add('active')
          toggle?.setAttribute('aria-expanded', 'true')
        }
      } else {
        link.removeAttribute('aria-current')
      }
    }

    for (const button of document.querySelectorAll('.sidebar .line-button[data-href]')) {
      const target = new URL(button.dataset.href, window.location.href)
      button.classList.toggle(
        'active',
        target.origin === window.location.origin && target.pathname === currentPath,
      )
    }
  }

  function addThemeControl() {
    if (document.querySelector('#themeToggle, .app-theme-toggle')) return
    const header = document.querySelector(
      '.page-header, .topbar, body > .top, body > header, .content > header',
    )
    if (!header) return

    const button = document.createElement('button')
    button.className = 'app-theme-toggle'
    button.type = 'button'
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"></svg><span data-theme-label></span>'
    button.addEventListener('click', () => {
      applyTheme(root.dataset.theme === 'dark' ? 'light' : 'dark')
    })
    const actions = header.querySelector('.top-actions, .header-actions')
    ;(actions || header).append(button)
  }

  let savedTheme = 'light'
  try {
    savedTheme = localStorage.getItem('packhouseTheme') || 'light'
  } catch (error) {
    console.warn('Unable to read the saved appearance preference:', error)
  }
  root.dataset.theme = savedTheme === 'dark' ? 'dark' : 'light'

  const initialize = () => {
    addNavIcons()
    markCurrentNavigation()
    addThemeControl()
    applyTheme(root.dataset.theme)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true })
  } else {
    initialize()
  }

  window.addEventListener('storage', event => {
    if (event.key === 'packhouseTheme') applyTheme(event.newValue)
  })
})()

