(() => {
  const nativeFetch = window.fetch.bind(window)
  const actionStates = new WeakMap()
  let pendingInitialRequests = 0
  let pageLoaded = document.readyState === 'complete'
  let initialLoadingFinished = pageLoaded
  let recentAction = null
  let hideTimer
  let pageIndicator

  function isDataRequest(input) {
    try {
      const requestUrl = input instanceof Request ? input.url : input
      const url = new URL(requestUrl, window.location.href)
      return (url.origin === window.location.origin && url.pathname.startsWith('/api/'))
        || /\/(rest|auth|functions|storage)\/v1\//.test(url.pathname)
    } catch {
      return false
    }
  }

  function getPageRegion() {
    return document.querySelector('main, .main-content, .content, .app-shell, form') || document.body
  }

  function showPageIndicator() {
    if (!pageIndicator) {
      pageIndicator = document.createElement('div')
      pageIndicator.className = 'app-loading-status'
      pageIndicator.setAttribute('role', 'status')
      pageIndicator.setAttribute('aria-live', 'polite')
      pageIndicator.innerHTML = '<span class="app-loading-spinner" aria-hidden="true"></span><span>Loading page data…</span>'
    }

    const region = getPageRegion()
    if (!region) {
      document.addEventListener('DOMContentLoaded', showPageIndicator, { once: true })
      return
    }
    if (pageIndicator.parentElement !== region) region.prepend(pageIndicator)
    pageIndicator.hidden = false
  }

  function hidePageIndicator() {
    if (pageIndicator) pageIndicator.hidden = true
  }

  function finishInitialLoadingWhenReady() {
    if (!pageLoaded || pendingInitialRequests > 0) return
    clearTimeout(hideTimer)
    hideTimer = setTimeout(() => {
      if (pageLoaded && pendingInitialRequests === 0) {
        initialLoadingFinished = true
        hidePageIndicator()
      }
    }, 180)
  }

  function beginActionLoading(target) {
    if (!target) return () => {}

    let state = actionStates.get(target)
    if (!state) {
      const spinner = document.createElement('span')
      spinner.className = 'app-loading-spinner app-loading-spinner-small'
      spinner.setAttribute('aria-hidden', 'true')
      state = {
        count: 0,
        spinner,
        hadAriaBusy: target.hasAttribute('aria-busy'),
        previousAriaBusy: target.getAttribute('aria-busy'),
      }
      actionStates.set(target, state)
      target.append(spinner)
    }

    state.count += 1
    target.setAttribute('aria-busy', 'true')
    return () => {
      state.count -= 1
      if (state.count > 0) return
      state.spinner.remove()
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
      pendingInitialRequests += 1
      showPageIndicator()
    }

    const action = !tracksInitialLoad
      && recentAction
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
