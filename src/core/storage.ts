// Core localStorage persistence for the store.
import type { Store } from './types'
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
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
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