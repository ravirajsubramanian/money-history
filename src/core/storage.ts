// Core localStorage persistence for the store.
import type { Store } from './types'
import { STORAGE_KEY } from './types'

// A persisted snapshot is trusted only if it has the shape this version
// writes; a hand-edited or truncated record is dropped rather than being
// allowed to crash every page that renders the history tables.
const isWellFormedSnapshot = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  const s = value as Record<string, unknown>
  return (
    typeof s.id === 'string' &&
    typeof s.date === 'string' &&
    Number.isFinite(s.netWorth) &&
    Number.isFinite(s.debts) &&
    typeof s.investments === 'object' &&
    s.investments !== null &&
    !Array.isArray(s.investments)
  )
}

export const createEmptyStore = (): Store => ({
  accounts: [],
  actions: [],
  templates: [],
  investments: [],
  debts: [],
  snapshots: [],
})

export { STORAGE_KEY }

export const loadStore = (): Store => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createEmptyStore()
    const parsed = JSON.parse(raw) as Partial<Store>
    return {
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      actions: Array.isArray(parsed.actions) ? parsed.actions : [],
      templates: Array.isArray(parsed.templates) ? parsed.templates : [],
      investments: Array.isArray(parsed.investments) ? parsed.investments : [],
      debts: Array.isArray(parsed.debts) ? parsed.debts : [],
      snapshots: Array.isArray(parsed.snapshots)
        ? parsed.snapshots.filter(isWellFormedSnapshot)
        : [],
    }
  } catch {
    return createEmptyStore()
  }
}

export const saveStore = (store: Store): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    // localStorage unavailable (private mode, quota). Keep in-memory only.
  }
}