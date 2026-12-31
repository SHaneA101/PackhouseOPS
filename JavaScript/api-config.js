// The public frontend uses the Windows backend through Cloudflare Tunnel.
// Local development remains same-origin unless this value is overridden.
const publicApiBaseUrl = 'https://api.packhouse-operations.com'
const localFileApiBaseUrl = 'http://localhost:3000'
const publicFrontendHosts = new Set([
  'packhouse-operations.com',
  'www.packhouse-operations.com',
  'shanea101.github.io',
])
const isLocalFileFrontend = window.location.protocol === 'file:'
window.PACKHOUSE_API_BASE_URL = window.PACKHOUSE_API_BASE_URL || (
  isLocalFileFrontend
    ? localFileApiBaseUrl
    : publicFrontendHosts.has(window.location.hostname) ? publicApiBaseUrl : ''
);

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
      const parsed = new URL(baseValue, isLocalFileFrontend ? localFileApiBaseUrl : window.location.origin)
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
    const url = new URL(String(value), isLocalFileFrontend ? localFileApiBaseUrl : window.location.origin)
    if (!url.pathname.startsWith('/api/')) return value
    if (window.packhouseFruitWorkstation === true && url.pathname.startsWith('/api/fruit-ai/')) {
      return `${localFileApiBaseUrl}${url.pathname}${url.search}`
    }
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
