(() => {
  const allowedRestrictedPages = new Set([
    '/Pages/index.html',
    '/Pages/line-checks.html',
    '/Pages/line-faults.html',
    '/Pages/maintenance-history.html',
    '/Pages/maf-rhoda-sizer-greenline.html',
    '/Pages/greenline-infeed.html',
    '/Pages/blueline-infeed.html',
    '/Pages/blueline-sizer.html',
  ])
  const root = document.documentElement
  root.dataset.accessChecking = 'true'

  const style = document.createElement('style')
  style.textContent = [
    'html[data-access-checking="true"] body{visibility:hidden!important}',
    'html[data-access-blocked="true"] body{visibility:visible!important}',
  ].join('')
  document.head.append(style)

  function showError(message) {
    root.dataset.accessBlocked = 'true'
    document.body.innerHTML = ''
    const main = document.createElement('main')
    main.style.cssText = 'max-width:640px;margin:12vh auto;padding:24px;font:16px sans-serif'
    const heading = document.createElement('h1')
    heading.textContent = 'Access check unavailable'
    const detail = document.createElement('p')
    detail.textContent = message
    main.append(heading, detail)
    document.body.append(main)
  }

  function reveal() {
    delete root.dataset.accessChecking
  }

  function hideUnauthorizedNavigation() {
    for (const link of document.querySelectorAll('a[href]')) {
      const target = new URL(link.href, window.location.href)
      const targetPath = target.pathname === '/' ? '/Pages/index.html' : target.pathname
      const allowed = target.origin === window.location.origin
        && (allowedRestrictedPages.has(targetPath)
          || (targetPath === '/Pages/index.html' && target.hash === '#dashboard'))
      if (!allowed) {
        link.hidden = true
        const item = link.closest('li')
        if (item) item.hidden = true
      }
    }

    for (const dropdown of document.querySelectorAll('.nav-dropdown')) {
      if (!dropdown.querySelector('a:not([hidden])')) dropdown.hidden = true
    }
  }

  async function loadScript(source) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = source
      script.onload = resolve
      script.onerror = () => reject(new Error(`Could not load ${source}`))
      document.head.append(script)
    })
  }

  async function checkAccess() {
    try {
      if (!window.supabase) {
        await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2')
      }
      if (!window.packhouseSupabase) await loadScript('/JavaScript/supabase-config.js')
      const client = await window.packhouseSupabaseReady
      const { data: { user }, error: userError } = await client.auth.getUser()
      if (userError) throw userError
      if (!user) {
        window.location.replace('/Pages/login.html')
        return
      }

      const { data: restricted, error } = await client.rpc('has_role', {
        required_role: 'maintenance_reports',
      })
      if (error) throw error

      if (restricted) {
        root.dataset.maintenanceOnly = 'true'
        const currentPath = window.location.pathname === '/'
          ? '/Pages/index.html'
          : window.location.pathname
        if (!allowedRestrictedPages.has(currentPath)) {
          window.location.replace('/Pages/index.html?access=denied')
          return
        }
        if (document.readyState === 'loading') {
          await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
        }
        hideUnauthorizedNavigation()
        if (window.location.search.includes('access=denied')) {
          const notice = document.createElement('p')
          notice.setAttribute('role', 'status')
          notice.textContent = 'Your account can access the dashboard and maintenance pages only.'
          notice.style.cssText = 'margin:12px;padding:12px;background:#fff3cd;color:#664d03;border-radius:6px'
          document.body.prepend(notice)
        }
      }
      reveal()
    } catch (error) {
      console.error('Application access check failed:', error)
      showError('Please refresh the page or contact an administrator if this continues.')
    }
  }

  checkAccess()
})()

