// Tools section: pure logic for the advance-tax calculator (issue #55).
// The calculator is standalone — its inputs are entered by hand and are not
// connected to the app's investments or income records. The tax model is a
// deliberately simple estimate, not a full slabs computation.

import type {
  AdvanceTaxCalculatorInputs,
  AdvanceTaxEstimate,
  CalculatorCategoryKey,
  CalculatorEntry,
} from './types'
import { newId } from '../../shared/ids'
import { ValidationError } from '../../shared/errors'

// The slab-rate choices: 0 to 30 in 5% gaps. The user picks one; the
// estimate applies it to all slab-rate income as a marginal rate.
export const SLAB_RATE_OPTIONS: number[] = [0, 5, 10, 15, 20, 25, 30]

// Tax rates used by the estimate. Equity short-term gains are taxed at a
// flat 20%; long-term gains (equity and gold ETF) at 12.5%, with the
// ₹1,25,000 annual exemption applying only to the qualifying equity
// gains — gold ETF long-term gains get no exemption. Interest, dividends,
// gold ETF short-term and debt funds are taxed at the user's slab rate.
// No cess is modelled — keep it a simple estimate.
export const EQUITY_SHORT_TERM_RATE_PCT = 20
export const LONG_TERM_RATE_PCT = 12.5
export const LONG_TERM_EXEMPTION = 125_000

// The advance-tax instalment schedule, shown on the Tools homepage. The
// percentage is the cumulative share of the year's tax due by the date.
export const ADVANCE_TAX_DUE_DATES: {
  dueDate: string
  cumulativePct: number
}[] = [
  { dueDate: '15 June', cumulativePct: 15 },
  { dueDate: '15 September', cumulativePct: 45 },
  { dueDate: '15 December', cumulativePct: 75 },
  { dueDate: '15 March', cumulativePct: 100 },
]

// Important links to the tax portal, shown on the Tools homepage. Both
// use the published destination; the old bare-domain and e-Pay Tax hosts
// no longer resolve.
export const TAX_PORTAL_LINKS: { label: string; url: string }[] = [
  {
    label: 'Income Tax e-Filing portal',
    url: 'https://www.incometax.gov.in/iec/foportal/',
  },
]

// A fresh, empty input set: no entries and the lowest slab rate.
export const createEmptyAdvanceTaxCalculator = (): AdvanceTaxCalculatorInputs => ({
  slabRatePct: SLAB_RATE_OPTIONS[0],
  bankInterest: [],
  dividends: [],
  equityShortTerm: [],
  equityLongTerm: [],
  goldEtfShortTerm: [],
  goldEtfLongTerm: [],
  debtFunds: [],
  advanceTaxPaid: [],
})

// A new empty entry with a fresh id.
export const newCalculatorEntry = (name = ''): CalculatorEntry => ({
  id: newId(),
  name: name.trim(),
  amount: 0,
})

// One category's totals.
const sumEntries = (entries: CalculatorEntry[]): number =>
  entries.reduce((total, e) => total + e.amount, 0)

// The advance-tax estimate for one input set. The ₹1,25,000 long-term
// exemption applies only to the qualifying equity long-term gains; the
// gold ETF long-term gains are added after it and get no exemption. Each
// percentage rate is divided by 100 before multiplying so no intermediate
// product can overflow.
export const computeAdvanceTaxEstimate = (
  inputs: AdvanceTaxCalculatorInputs,
): AdvanceTaxEstimate => {
  const slabIncome =
    sumEntries(inputs.bankInterest) +
    sumEntries(inputs.dividends) +
    sumEntries(inputs.goldEtfShortTerm) +
    sumEntries(inputs.debtFunds)
  const taxOnSlabIncome = slabIncome * (inputs.slabRatePct / 100)

  const equityShortTermGains = sumEntries(inputs.equityShortTerm)
  const taxOnEquityShortTerm =
    equityShortTermGains * (EQUITY_SHORT_TERM_RATE_PCT / 100)

  const equityLongTerm = sumEntries(inputs.equityLongTerm)
  const goldEtfLongTermTotal = sumEntries(inputs.goldEtfLongTerm)
  const longTermGains = equityLongTerm + goldEtfLongTermTotal
  const ltcgExemptionApplied = Math.min(equityLongTerm, LONG_TERM_EXEMPTION)
  const taxableLongTerm = longTermGains - ltcgExemptionApplied
  const taxOnLongTerm = taxableLongTerm * (LONG_TERM_RATE_PCT / 100)

  // Total earnings are the income categories only — the advance tax
  // already paid is not earnings.
  const totalEarnings = slabIncome + equityShortTermGains + longTermGains
  const totalTax = taxOnSlabIncome + taxOnEquityShortTerm + taxOnLongTerm
  const advanceTaxPaid = sumEntries(inputs.advanceTaxPaid)

  return {
    bankInterest: sumEntries(inputs.bankInterest),
    dividends: sumEntries(inputs.dividends),
    goldEtfShortTerm: sumEntries(inputs.goldEtfShortTerm),
    debtFunds: sumEntries(inputs.debtFunds),
    equityLongTerm: sumEntries(inputs.equityLongTerm),
    goldEtfLongTerm: sumEntries(inputs.goldEtfLongTerm),
    slabIncome,
    taxOnSlabIncome,
    equityShortTermGains,
    taxOnEquityShortTerm,
    longTermGains,
    ltcgExemptionApplied,
    taxableLongTerm,
    taxOnLongTerm,
    totalEarnings,
    totalTax,
    advanceTaxPaid,
    balance: totalTax - advanceTaxPaid,
  }
}

// Every entry-list category key of the input set, for iteration.
const CATEGORY_KEYS: CalculatorCategoryKey[] = [
  'bankInterest',
  'dividends',
  'equityShortTerm',
  'equityLongTerm',
  'goldEtfShortTerm',
  'goldEtfLongTerm',
  'debtFunds',
  'advanceTaxPaid',
]

// Validates a whole input set before it is saved: the slab rate must be one
// of the offered options and every entry amount must be a finite number
// ≥ 0. The entry name is free-form and may be empty.
export const validateAdvanceTaxCalculatorInputs = (
  inputs: AdvanceTaxCalculatorInputs,
): void => {
  if (!SLAB_RATE_OPTIONS.includes(inputs.slabRatePct)) {
    throw new ValidationError(
      'Choose a slab rate between 0 and 30% in 5% steps.',
    )
  }
  for (const key of CATEGORY_KEYS) {
    for (const entry of inputs[key]) {
      if (!Number.isFinite(entry.amount) || entry.amount < 0) {
        throw new ValidationError(
          'Every amount must be a number of ₹0 or more.',
        )
      }
    }
  }
}

// True for a well-formed entry: a string id, a string name, and a finite
// amount of ₹0 or more.
const isWellFormedEntry = (value: unknown): value is CalculatorEntry => {
  if (typeof value !== 'object' || value === null) return false
  const e = value as Record<string, unknown>
  return (
    typeof e.id === 'string' &&
    typeof e.name === 'string' &&
    typeof e.amount === 'number' &&
    Number.isFinite(e.amount) &&
    e.amount >= 0
  )
}

// Normalises a persisted input set: keeps only well-formed entries and the
// slab rate this version writes; anything hand-edited or truncated falls
// back to the empty defaults so a corrupted value can never poison the
// estimate.
export const normalizeAdvanceTaxCalculatorInputs = (
  value: unknown,
): AdvanceTaxCalculatorInputs => {
  const fallback = createEmptyAdvanceTaxCalculator()
  if (typeof value !== 'object' || value === null) return fallback
  const raw = value as Record<string, unknown>
  const slabRatePct =
    typeof raw.slabRatePct === 'number' &&
    SLAB_RATE_OPTIONS.includes(raw.slabRatePct)
      ? raw.slabRatePct
      : fallback.slabRatePct
  const normalizeList = (list: unknown): CalculatorEntry[] =>
    Array.isArray(list) ? list.filter(isWellFormedEntry) : []
  const result: AdvanceTaxCalculatorInputs = {
    slabRatePct,
    bankInterest: normalizeList(raw.bankInterest),
    dividends: normalizeList(raw.dividends),
    equityShortTerm: normalizeList(raw.equityShortTerm),
    equityLongTerm: normalizeList(raw.equityLongTerm),
    goldEtfShortTerm: normalizeList(raw.goldEtfShortTerm),
    goldEtfLongTerm: normalizeList(raw.goldEtfLongTerm),
    debtFunds: normalizeList(raw.debtFunds),
    advanceTaxPaid: normalizeList(raw.advanceTaxPaid),
  }
  return result
}