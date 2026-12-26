// Core localStorage persistence for the store.
import type { Store } from './types'
import type { Account, BalanceCorrection } from '../sections/accounts/types'
import type { AdvanceTaxPayment, ManualGain, TaxSettings } from '../sections/tax/types'
import type { ToolsState } from '../sections/tools/types'
import {
  createDefaultTaxSettings,
  isWellFormedManualGain,
  isValidFinancialYear,
} from '../sections/tax/logic'
import {
  createEmptyAdvanceTaxCalculator,
  normalizeAdvanceTaxCalculatorInputs,
  normalizeGoals,
} from '../sections/tools/logic'
import {
  createEmptyDiaryState,
  normalizeDiaryState,
} from '../sections/diary/logic'
import { STORAGE_KEY } from './types'

// Default tax settings live in the tax section; see createDefaultTaxSettings.

// A persisted advance-tax payment is trusted only if it has the shape this
// version writes; a hand-edited or truncated record is dropped.
const isWellFormedAdvanceTax = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  const p = value as Record<string, unknown>
  return (
    typeof p.id === 'string' &&
    typeof p.financialYear === 'string' &&
    isValidFinancialYear(p.financialYear) &&
    typeof p.notes === 'string' &&
    typeof p.amount === 'number' &&
    Number.isFinite(p.amount) &&
    p.amount > 0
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
  const manualGains = Array.isArray(t.manualGains)
    ? t.manualGains.filter(isWellFormedManualGain) as ManualGain[]
    : []
  return { regime, slabRatePct, advanceTaxes, manualGains }
}

// The tools state is normalised per sub-section: the calculator inputs go
// through the tools section's own normaliser so a hand-edited or truncated
// value falls back to the empty defaults, and the goal list keeps only
// well-formed goals.
const normalizeTools = (value: unknown): ToolsState => {
  if (typeof value !== 'object' || value === null) {
    return {
      advanceTaxCalc: createEmptyAdvanceTaxCalculator(),
      goals: [],
    }
  }
  const t = value as Record<string, unknown>
  return {
    advanceTaxCalc: normalizeAdvanceTaxCalculatorInputs(t.advanceTaxCalc),
    goals: normalizeGoals(t.goals),
  }
}

// A persisted balance correction is trusted only if it has the shape this
// version writes (delta consistent with old/new); a hand-edited or
// truncated entry is dropped.
const isWellFormedBalanceCorrection = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  const c = value as Record<string, unknown>
  return (
    typeof c.id === 'string' &&
    typeof c.date === 'string' &&
    typeof c.oldBalance === 'number' &&
    Number.isFinite(c.oldBalance) &&
    typeof c.newBalance === 'number' &&
    Number.isFinite(c.newBalance) &&
    typeof c.delta === 'number' &&
    Number.isFinite(c.delta) &&
    c.delta === c.newBalance - c.oldBalance &&
    (c.reason === undefined || typeof c.reason === 'string')
  )
}

// Accounts pass through as before, except that entries that are not
// non-null objects are dropped (a hand-edited store cannot crash the
// derivation) and the optional corrections field is normalised to a
// well-formed array so the balance derivation can read it
// unconditionally; records saved before corrections existed stay valid
// without the field.
const normalizeAccounts = (value: unknown): Account[] => {
  if (!Array.isArray(value)) return []
  return value
    .filter((a): a is Account => typeof a === 'object' && a !== null)
    .map((acct) => {
      if (acct.corrections === undefined) return acct
      const corrections = Array.isArray(acct.corrections)
        ? (
            acct.corrections.filter(
              isWellFormedBalanceCorrection,
            ) as BalanceCorrection[]
          )
        : []
      return { ...acct, corrections }
    })
}

export const createEmptyStore = (): Store => ({
  accounts: [],
  actions: [],
  templates: [],
  investments: [],
  debts: [],
  tax: createDefaultTaxSettings(),
  tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] },
  diary: createEmptyDiaryState(),
})

export { STORAGE_KEY }

export const loadStore = (): Store => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createEmptyStore()
    const parsed = JSON.parse(raw) as Partial<Store>
    return {
      accounts: normalizeAccounts(parsed.accounts),
      actions: Array.isArray(parsed.actions) ? parsed.actions : [],
      templates: Array.isArray(parsed.templates) ? parsed.templates : [],
      investments: Array.isArray(parsed.investments) ? parsed.investments : [],
      debts: Array.isArray(parsed.debts) ? parsed.debts : [],
      tax: normalizeTaxSettings(parsed.tax),
      tools: normalizeTools(parsed.tools),
      diary: normalizeDiaryState(parsed.diary),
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