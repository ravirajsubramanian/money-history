// Core localStorage persistence for the store.
import type { Store } from './types'
import type { AdvanceTaxPayment, TaxSettings } from '../sections/tax/types'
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

// Default tax settings: the new regime, no slab rate entered yet (0 means
// unset — the tax report shows zero tax until the user sets a rate), and
// no advance-tax payments.
export const createDefaultTaxSettings = (): TaxSettings => ({
  regime: 'new',
  slabRatePct: 0,
  advanceTaxes: [],
})

// A persisted advance-tax payment is trusted only if it has the shape this
// version writes; a hand-edited or truncated record is dropped.
const isWellFormedAdvanceTax = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  const p = value as Record<string, unknown>
  return (
    typeof p.id === 'string' &&
    typeof p.financialYear === 'string' &&
    /^\d{4}-\d{2}$/.test(p.financialYear) &&
    Number.isFinite(p.amount) &&
    typeof p.notes === 'string'
  )
}

// A persisted tax settings object is trusted only if it has the shape this
// version writes; otherwise the defaults are used.
const normalizeTaxSettings = (value: unknown): TaxSettings => {
  if (typeof value !== 'object' || value === null) return createDefaultTaxSettings()
  const t = value as Record<string, unknown>
  const regime = t.regime === 'old' || t.regime === 'new' ? t.regime : 'new'
  const slabRatePct =
    typeof t.slabRatePct === 'number' &&
    Number.isFinite(t.slabRatePct) &&
    t.slabRatePct >= 0 &&
    t.slabRatePct <= 100
      ? t.slabRatePct
      : 0
  const advanceTaxes = Array.isArray(t.advanceTaxes)
    ? t.advanceTaxes.filter(isWellFormedAdvanceTax) as AdvanceTaxPayment[]
    : []
  return { regime, slabRatePct, advanceTaxes }
}

export const createEmptyStore = (): Store => ({
  accounts: [],
  actions: [],
  templates: [],
  investments: [],
  debts: [],
  snapshots: [],
  tax: createDefaultTaxSettings(),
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
      tax: normalizeTaxSettings(parsed.tax),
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