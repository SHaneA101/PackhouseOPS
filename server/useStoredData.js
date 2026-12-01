import { useEffect, useState } from 'react'

/**
 * Shared localStorage-backed array state hook.
 * Mirrors the pattern used by the existing capture panels (rejects, rework,
 * labels, checklists) so every panel behaves consistently.
 *
 * @param {string} storageKey  localStorage key
 * @param {Array}  initial     optional initial array value
 */
export function useStoredData(storageKey, initial = []) {
  const [entries, setEntries] = useState(initial)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) setEntries(JSON.parse(raw))
    } catch (err) {
      console.error(`Failed to load ${storageKey} from localStorage:`, err)
    }
  }, [storageKey])

  const save = (next) => {
    setEntries(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch (err) {
      console.error(`Failed to save ${storageKey} to localStorage:`, err)
    }
  }

  const add = (entry) => save([{ id: Date.now(), ...entry }, ...entries])

  const remove = (id) => save(entries.filter((en) => en.id !== id))

  const clear = () => save([])

  return { entries, setEntries: save, add, remove, clear }
}
