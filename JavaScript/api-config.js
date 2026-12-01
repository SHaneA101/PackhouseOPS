// Configure this once the Windows backend has a public Cloudflare Tunnel URL.
// Leave empty for local same-origin development.
window.PACKHOUSE_API_BASE_URL = window.PACKHOUSE_API_BASE_URL || ''

(() => {
  const readConfiguredBase = () => {
    const metaValue = document.querySelector('meta[name="packhouse-api-base"]')?.content
    let localValue = ''
    try {
      localValue = window.localStorage.getItem('packhouseApiBaseUrl') || ''
    } catch {
      // Local storage can be unavailable in private browsing or embedded pages.
    }
    return window.PACKHOUSE_API_BASE_URL || metaValue || localValue
  }

  const baseValue = String(readConfiguredBase() || '').trim()
  let apiBase = ''
  if (baseValue) {
    try {
      const parsed = new URL(baseValue, window.location.origin)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        apiBase = parsed.toString().replace(/\/$/, '')
      }
    } catch {
      console.warn('Invalid Packhouse API base URL:', baseValue)
    }
  }

  window.packhouseApiBase = apiBase

  if (!apiBase || typeof window.fetch !== 'function') return

  const rewriteUrl = value => {
    const url = new URL(String(value), window.location.origin)
    if (!url.pathname.startsWith('/api/')) return value
    return `${apiBase}${url.pathname}${url.search}${url.hash}`
  }

  const nativeFetch = window.fetch.bind(window)
  window.fetch = (input, init) => {
    if (input instanceof Request) {
      return nativeFetch(new Request(rewriteUrl(input.url), input), init)
    }
    return nativeFetch(rewriteUrl(input), init)
  }

  if (typeof window.EventSource === 'function') {
    const NativeEventSource = window.EventSource
    const PackhouseEventSource = function (url, config) {
      return new NativeEventSource(rewriteUrl(url), config)
    }
    PackhouseEventSource.prototype = NativeEventSource.prototype
    PackhouseEventSource.CONNECTING = NativeEventSource.CONNECTING
    PackhouseEventSource.OPEN = NativeEventSource.OPEN
    PackhouseEventSource.CLOSED = NativeEventSource.CLOSED
    window.EventSource = PackhouseEventSource
  }
})()
