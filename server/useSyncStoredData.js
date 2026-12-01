import { useEffect, useState } from 'react'
import { saveRecordRemote, fetchRecords } from '../services/recordService.js'

/**
 * Combined local + Supabase sync hook for capture panels.
 *
 * Behaves like `useStoredData` (localStorage mirror) but also syncs each new
 * entry to the Supabase `packhouse_records` table and logs a history event.
 *
 * @param {object} opts
 * @param {string} opts.recordType   record_type used in Supabase
 * @param {string} opts.storageKey   localStorage mirror key
 * @param {string} [opts.commodity]  'citrus' | 'stonefruit' | null
 * @param {string} [opts.department] human-readable department name
 */
export function useSyncStoredData({ recordType, storageKey, commodity = null, department = null }) {
  const [entries, setEntries] = useState([])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const remote = await fetchRecords(recordType)
        if (cancelled) return
        if (remote && remote.length) {
          // Prefer remote records; map payload back into entry shape.
          const mapped = remote.map((r) => ({ id: r.id, ...(r.payload || {}) }))
          setEntries(mapped)
        } else {
          // Fall back to localStorage mirror.
          const raw = localStorage.getItem(storageKey)
          if (raw) setEntries(JSON.parse(raw))
        }
      } catch (err) {
        console.warn('Failed to load synced records:', err)
        const raw = localStorage.getItem(storageKey)
        if (raw) setEntries(JSON.parse(raw))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [recordType, storageKey])

  const add = async (entry) => {
    const withId = { id: Date.now(), createdAt: new Date().toISOString(), ...entry }
    setEntries((prev) => [withId, ...prev])
    await saveRecordRemote({
      recordType,
      entry: withId,
      storageKey,
      commodity,
      department,
      summary: entry,
    })
    return withId
  }

  const remove = (id) => {
    setEntries((prev) => prev.filter((en) => en.id !== id))
    try {
      const raw = localStorage.getItem(storageKey)
      const list = raw ? JSON.parse(raw) : []
      localStorage.setItem(storageKey, JSON.stringify(list.filter((en) => en.id !== id)))
    } catch (err) {
      console.error('Failed to update local mirror:', err)
    }
  }

  const clear = () => {
    setEntries([])
    try {
      localStorage.setItem(storageKey, JSON.stringify([]))
    } catch (err) {
      console.error('Failed to clear local mirror:', err)
    }
  }

  return { entries, add, remove, clear }
}
