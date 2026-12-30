(() => {
  const sheet = document.createElement('link')
  sheet.rel = 'stylesheet'
  sheet.href = new URL('../CSS/app-loading.css', document.currentScript.src).href
  document.head.append(sheet)

  const guideUrl = new URL('packhouse-guide.js', document.currentScript.src)
  function loadGuide() {
    if (document.documentElement.dataset.accessChecking) return
    accessObserver.disconnect()
    if (document.documentElement.dataset.accessBlocked || document.documentElement.dataset.maintenanceOnly) return
    if (!/\/(login|register|privacy|terms)\.html$/i.test(location.pathname)) {
      import(guideUrl.href).catch(error => console.warn('Guide unavailable:', error.message))
    }
  }
  const accessObserver = new MutationObserver(loadGuide)
  document.addEventListener('DOMContentLoaded', () => {
    accessObserver.observe(document.documentElement, { attributes:true, attributeFilter:['data-access-checking'] })
    loadGuide()
  }, {once:true})

  const nativeFetch = window.fetch.bind(window)
  const actionStates = new WeakMap()
  let pendingInitialRequests = 0
  let pageLoaded = document.readyState === 'complete'
  let initialLoadingFinished = pageLoaded
  let recentAction = null
  let hideTimer
  let showTimer
  let pageIndicator
  let deadline

  function isDataRequest(input) {
    try {
      const requestUrl = input instanceof Request ? input.url : input
      const url = new URL(requestUrl, window.location.href)
      return url.pathname.startsWith('/api/')
        || /\/(rest|auth|functions|storage)\/v1\//.test(url.pathname)
    } catch {
      return false
    }
  }

  function showPageIndicator() {
    if (initialLoadingFinished || !pendingInitialRequests || pageIndicator) return
    document.documentElement.setAttribute('data-app-loading', '')
    pageIndicator = document.createElement('div')
    pageIndicator.className = 'app-loading-status'
    pageIndicator.setAttribute('role', 'status')
    pageIndicator.textContent = 'Loading page data'
    const mount = () => {
      if (!initialLoadingFinished) document.body.append(pageIndicator)
    }
    if (document.body) mount()
    else document.addEventListener('DOMContentLoaded', mount, { once: true })
    // A long-running request must not keep usable content masked indefinitely.
    deadline = setTimeout(finishInitialLoading, 12000)
  }

  function finishInitialLoading() {
    initialLoadingFinished = true
    clearTimeout(showTimer)
    clearTimeout(deadline)
    clearTimeout(hideTimer)
    document.documentElement.removeAttribute('data-app-loading')
    pageIndicator?.remove()
  }

  function finishInitialLoadingWhenReady() {
    if (initialLoadingFinished || pendingInitialRequests > 0) return
    clearTimeout(showTimer)
    if (pageLoaded) {
      clearTimeout(hideTimer)
      hideTimer = setTimeout(finishInitialLoading, 120)
    }
  }

  function beginActionLoading(target) {
    if (!target) return () => {}

    let state = actionStates.get(target)
    if (!state) {
      state = {
        count: 0,
        timer: setTimeout(() => target.setAttribute('data-app-action-loading', ''), 120),
        hadAriaBusy: target.hasAttribute('aria-busy'),
        previousAriaBusy: target.getAttribute('aria-busy'),
      }
      actionStates.set(target, state)
    }

    state.count += 1
    target.setAttribute('aria-busy', 'true')
    return () => {
      state.count -= 1
      if (state.count > 0) return
      clearTimeout(state.timer)
      target.removeAttribute('data-app-action-loading')
      if (state.hadAriaBusy) {
        target.setAttribute('aria-busy', state.previousAriaBusy)
      } else {
        target.removeAttribute('aria-busy')
      }
      actionStates.delete(target)
    }
  }

  function rememberAction(target) {
    if (!target) return
    recentAction = { target, expiresAt: Date.now() + 1500 }
  }

  document.addEventListener('click', event => {
    const target = event.target instanceof Element
      ? event.target.closest('button, [role="button"]')
      : null
    rememberAction(target)
  }, true)

  document.addEventListener('submit', event => {
    rememberAction(event.target.querySelector('button[type="submit"], button:not([type])'))
  }, true)

  document.addEventListener('change', event => {
    const control = event.target instanceof Element
      ? event.target.closest('select')
      : null
    if (control) rememberAction(control.parentElement)
  }, true)

  window.addEventListener('load', () => {
    pageLoaded = true
    finishInitialLoadingWhenReady()
  }, { once: true })

  window.fetch = (...args) => {
    if (!isDataRequest(args[0])) return nativeFetch(...args)

    clearTimeout(hideTimer)
    const tracksInitialLoad = !initialLoadingFinished
    if (tracksInitialLoad) {
      if (++pendingInitialRequests === 1 && !pageIndicator) {
        showTimer = setTimeout(showPageIndicator, 140)
      }
    }

    const action = recentAction
      && recentAction.expiresAt >= Date.now()
      ? recentAction.target
      : null
    const finishAction = beginActionLoading(action)

    const finishRequest = () => {
      finishAction()
      if (tracksInitialLoad) {
        pendingInitialRequests -= 1
        finishInitialLoadingWhenReady()
      }
    }

    try {
      return nativeFetch(...args).finally(finishRequest)
    } catch (error) {
      finishRequest()
      throw error
    }
  }
})()
