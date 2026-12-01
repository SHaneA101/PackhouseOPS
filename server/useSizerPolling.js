import { useEffect, useState } from 'react'
import { pollSizer } from '../services/sizerService.js'
import { buildDemoSizerData } from '../services/sizerDemoData.js'

/**
 * Polls the Orphea sizer API on an interval and exposes the latest reading,
 * plus connection state. The interval is driven by the API's `pollSeconds`
 * (default 180s) unless overridden. Pass an optional `lot` to query a
 * specific lot instead of the latest.
 *
 * When the live API is unreachable (offline / GitHub Pages / DB down), it
 * falls back to a clearly-labelled demo dataset so the dashboard is never
 * empty. Set `demoWhenOffline: false` to disable the fallback.
 */
export function useSizerPolling({ intervalMs, lot, line = 'greenline', demoWhenOffline = true } = {}) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [connected, setConnected] = useState(false)
  const [isDemo, setIsDemo] = useState(false)

  useEffect(() => {
    let cancelled = false
    let timer = null

    async function tick() {
      try {
        const result = await pollSizer(lot, line)
        if (!cancelled) {
          setData(result)
          setConnected(true)
          setError(null)
          setIsDemo(false)
          // Re-schedule based on the server's preferred poll interval.
          const ms = intervalMs ?? (result.pollSeconds ? result.pollSeconds * 1000 : 3000)
          if (timer) clearTimeout(timer)
          timer = setTimeout(tick, ms)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err))
          setConnected(false)
          if (demoWhenOffline) {
            // Serve a demo dataset so the dashboard is never empty.
            setData(buildDemoSizerData(lot, line))
            setIsDemo(true)
          } else {
            setData(null)
          }
          const ms = intervalMs ?? 3000
          if (timer) clearTimeout(timer)
          timer = setTimeout(tick, ms)
        }
      }
    }

    tick()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [intervalMs, lot, line, demoWhenOffline])

  return { data, error, connected, isDemo }
}
