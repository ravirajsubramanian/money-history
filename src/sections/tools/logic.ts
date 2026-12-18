// Tools section: pure logic for the advance-tax calculator (issue #55).
// The calculator is standalone — its inputs are entered by hand and are not
// connected to the app's investments or income records. The tax model is a
// deliberately simple estimate, not a full slabs computation.

import type {
  AddGoalPayload,
  AdvanceTaxCalculatorInputs,
  AdvanceTaxEstimate,
  CalculatorCategoryKey,
  CalculatorEntry,
  Goal,
  GoalPlan,
  GoalRiskLevel,
} from './types'
import { newId } from '../../shared/ids'
import { todayISO } from '../../shared/format'
import { isValidISODate } from '../../shared/dates'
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

// ---------------------------------------------------------------------------
// Goal calculator (issue #57)
// ---------------------------------------------------------------------------

// The current-phase risk levels a goal can be marked with, in display
// order (the conservative end first).
export const GOAL_RISK_LEVELS: GoalRiskLevel[] = ['low', 'medium', 'high']

// The goal theme colours: a small fixed palette of hex values the goal
// form picks from — no free-form colour input to validate.
export const GOAL_THEME_COLORS: string[] = [
  '#2563eb', // blue
  '#16a34a', // green
  '#d97706', // amber
  '#dc2626', // red
  '#7c3aed', // violet
  '#0d9488', // teal
]

// A popular goal offered as a quick-start template. The template fills the
// form completely (name, risk phase, colour, target, savings,
// expectations and a target date `yearsFromNow` ahead) so the user just
// edits the numbers to their own and saves.
export interface GoalTemplate {
  key: string
  label: string
  riskLevel: GoalRiskLevel
  themeColor: string
  targetAmount: number
  currentSavings: number
  expectedReturnPct: number
  inflationPct: number
  yearsFromNow: number
}

export const GOAL_TEMPLATES: GoalTemplate[] = [
  {
    key: 'retirement',
    label: 'Retirement',
    riskLevel: 'high',
    themeColor: '#2563eb',
    targetAmount: 50_000_000,
    currentSavings: 1_000_000,
    expectedReturnPct: 12,
    inflationPct: 6,
    yearsFromNow: 20,
  },
  {
    key: 'child-education',
    label: 'Child education',
    riskLevel: 'medium',
    themeColor: '#16a34a',
    targetAmount: 2_500_000,
    currentSavings: 200_000,
    expectedReturnPct: 10,
    inflationPct: 8,
    yearsFromNow: 15,
  },
  {
    key: 'wedding',
    label: 'Wedding',
    riskLevel: 'medium',
    themeColor: '#7c3aed',
    targetAmount: 1_500_000,
    currentSavings: 300_000,
    expectedReturnPct: 9,
    inflationPct: 6,
    yearsFromNow: 5,
  },
  {
    key: 'house-purchase',
    label: 'House purchase',
    riskLevel: 'low',
    themeColor: '#0d9488',
    targetAmount: 8_000_000,
    currentSavings: 1_000_000,
    expectedReturnPct: 8,
    inflationPct: 6,
    yearsFromNow: 7,
  },
  {
    key: 'vacation',
    label: 'Vacation',
    riskLevel: 'low',
    themeColor: '#d97706',
    targetAmount: 300_000,
    currentSavings: 50_000,
    expectedReturnPct: 7,
    inflationPct: 5,
    yearsFromNow: 2,
  },
]

// The ISO date `years` from `today` (default: today) — what a template
// seeds the target date with.
export const dateYearsFromNow = (
  years: number,
  today: string = todayISO(),
): string => {
  const [y, m, d] = today.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1 + years * 12, d))
  return date.toISOString().slice(0, 10)
}

// The farthest horizon the plan computation supports: months and growth
// factors stay finite within it, so the plan can never produce a NaN.
export const GOAL_MAX_HORIZON_YEARS = 50

// Validates a goal add/edit payload: a non-empty name, a colour from the
// palette, a known (optional) risk level, a positive target amount, a
// target date after today but within the supported horizon, non-negative
// savings, and the two percentage bounds. Throws a ValidationError on the
// first violation.
export const validateGoal = (payload: AddGoalPayload): void => {
  if (payload.name.trim() === '') {
    throw new ValidationError('Give the goal a name.')
  }
  if (!GOAL_THEME_COLORS.includes(payload.themeColor)) {
    throw new ValidationError('Choose a theme colour from the palette.')
  }
  // The risk level is an optional reference detail — it only has to be a
  // known level when one is given.
  if (
    payload.riskLevel !== undefined &&
    !GOAL_RISK_LEVELS.includes(payload.riskLevel)
  ) {
    throw new ValidationError('Choose a risk level for the goal.')
  }
  if (
    !Number.isFinite(payload.targetAmount) ||
    payload.targetAmount <= 0
  ) {
    throw new ValidationError(
      'The target amount must be more than ₹0.',
    )
  }
  if (!isValidISODate(payload.targetDate)) {
    throw new ValidationError('Choose the date the goal must be reached by.')
  }
  if (payload.targetDate <= todayISO()) {
    throw new ValidationError(
      'The target date must be in the future.',
    )
  }
  if (
    monthsBetween(todayISO(), payload.targetDate) >
    GOAL_MAX_HORIZON_YEARS * 12
  ) {
    throw new ValidationError(
      `The target date is too far away — at most ${GOAL_MAX_HORIZON_YEARS} years ahead.`,
    )
  }
  if (
    !Number.isFinite(payload.currentSavings) ||
    payload.currentSavings < 0
  ) {
    throw new ValidationError(
      'The current savings must be ₹0 or more.',
    )
  }
  if (
    !Number.isFinite(payload.expectedReturnPct) ||
    payload.expectedReturnPct < 0 ||
    payload.expectedReturnPct > 30
  ) {
    throw new ValidationError(
      'The expected return must be between 0 and 30%.',
    )
  }
  if (
    !Number.isFinite(payload.inflationPct) ||
    payload.inflationPct < 0 ||
    payload.inflationPct > 20
  ) {
    throw new ValidationError(
      'The expected inflation must be between 0 and 20%.',
    )
  }
}

// Adds a goal to the list (the pure list operation; validation is the
// caller's job — the store validates first).
export const addGoal = (goals: Goal[], payload: AddGoalPayload): Goal[] => [
  ...goals,
  {
    id: newId(),
    name: payload.name.trim(),
    themeColor: payload.themeColor,
    ...(payload.riskLevel !== undefined
      ? { riskLevel: payload.riskLevel }
      : {}),
    targetAmount: payload.targetAmount,
    targetDate: payload.targetDate,
    currentSavings: payload.currentSavings,
    expectedReturnPct: payload.expectedReturnPct,
    inflationPct: payload.inflationPct,
  },
]

// Removes a goal from the list.
export const removeGoal = (goals: Goal[], id: string): Goal[] =>
  goals.filter((g) => g.id !== id)

// Edits a goal in place. The id never changes; the name is trimmed.
export const updateGoal = (
  goals: Goal[],
  id: string,
  payload: AddGoalPayload,
): Goal[] =>
  goals.map((g) =>
    g.id !== id
      ? g
      : {
          ...g,
          name: payload.name.trim(),
          themeColor: payload.themeColor,
          ...(payload.riskLevel !== undefined
            ? { riskLevel: payload.riskLevel }
            : { riskLevel: undefined }),
          targetAmount: payload.targetAmount,
          targetDate: payload.targetDate,
          currentSavings: payload.currentSavings,
          expectedReturnPct: payload.expectedReturnPct,
          inflationPct: payload.inflationPct,
        },
  )

// Undo support: re-insert a previously deleted goal at its original slot.
export const restoreGoal = (goals: Goal[], goal: Goal, index?: number): Goal[] => {
  const next = [...goals]
  const at =
    index !== undefined && index >= 0 && index <= next.length
      ? index
      : next.length
  next.splice(at, 0, goal)
  return next
}

// The whole months between `fromIso` and `toIso` (calendar months; the day
// of month is ignored). Never negative.
const monthsBetween = (fromIso: string, toIso: string): number => {
  const [fy, fm] = fromIso.split('-').map(Number)
  const [ty, tm] = toIso.split('-').map(Number)
  const months = (ty - fy) * 12 + (tm - fm)
  return months > 0 ? months : 0
}

// The monthly compounding rate from an annual percentage, e.g. 12% →
// (1.12)^(1/12) − 1.
const monthlyRate = (annualPct: number): number =>
  Math.pow(1 + annualPct / 100, 1 / 12) - 1

// The future value of investing `perMonth` at the end of each month for
// `months` months at `rate` per month (annuity-due: invested at the start
// of each month). A zero rate simply sums the instalments.
const monthlyInvestmentFutureValue = (
  perMonth: number,
  months: number,
  rate: number,
): number => {
  if (months <= 0) return 0
  if (rate === 0) return perMonth * months
  return (
    perMonth * ((Math.pow(1 + rate, months) - 1) / rate) * (1 + rate)
  )
}

// Growth computations can overflow to Infinity on extreme inputs (an
// astronomic amount or, for a hand-edited record, a very far date). Clamp
// every derived value so nothing downstream ever divides Infinity by
// Infinity and prints a ₹NaN investment.
const clampFinite = (value: number): number => {
  if (Number.isFinite(value)) return value
  if (value > 0) return Number.MAX_VALUE
  if (value < 0) return -Number.MAX_VALUE
  return 0
}

// The goal plan for one goal: grows the target by inflation and the
// savings by the expected return to the target date, takes the shortfall,
// and solves the monthly investment that closes it. A goal whose savings
// already cover the (adjusted) target needs no monthly investment. A goal
// whose date has passed is reached (everything stops); a goal less than a
// calendar month from its (still future) date cannot be funded by a
// monthly instalment — its whole shortfall is funded immediately.
export const computeGoalPlan = (goal: Goal, today: string = todayISO()): GoalPlan => {
  const months = monthsBetween(today, goal.targetDate)
  const expired = goal.targetDate <= today
  const imminent = !expired && months === 0
  const years = months / 12
  const inflationAdjustedTarget = clampFinite(
    goal.targetAmount * Math.pow(1 + goal.inflationPct / 100, years),
  )
  const futureValueOfSavings = clampFinite(
    goal.currentSavings * Math.pow(1 + goal.expectedReturnPct / 100, years),
  )
  const shortfall = Math.max(0, inflationAdjustedTarget - futureValueOfSavings)
  const rate = monthlyRate(goal.expectedReturnPct)
  const sipFactor =
    rate === 0
      ? months
      : clampFinite(((Math.pow(1 + rate, months) - 1) / rate) * (1 + rate))
  const monthlyInvestment =
    expired || shortfall === 0
      ? 0
      : imminent
        ? shortfall
        : clampFinite(shortfall / sipFactor)
  const monthlyInvestmentTotal = imminent
    ? shortfall
    : monthlyInvestment * months
  const projectedTotal = clampFinite(
    futureValueOfSavings +
      monthlyInvestmentFutureValue(monthlyInvestment, months, rate) +
      (imminent ? shortfall : 0),
  )
  return {
    months,
    expired,
    inflationAdjustedTarget,
    futureValueOfSavings,
    shortfall,
    monthlyInvestment,
    monthlyInvestmentTotal,
    expectedReturns: clampFinite(
      projectedTotal - futureValueOfSavings - monthlyInvestmentTotal,
    ),
    projectedTotal,
  }
}

// The projected value at the end of month `m` for a goal: the savings
// grown plus the monthly investment accumulated so far.
export const projectedValueAtMonth = (
  goal: Goal,
  plan: GoalPlan,
  month: number,
): number => {
  const rate = monthlyRate(goal.expectedReturnPct)
  const savingsGrowth = Math.pow(1 + goal.expectedReturnPct / 100, month / 12)
  const investedGrowth = monthlyInvestmentFutureValue(
    plan.monthlyInvestment,
    Math.max(0, month),
    rate,
  )
  return goal.currentSavings * savingsGrowth + investedGrowth
}

// True for a well-formed goal: the shape this version writes.
const isWellFormedGoal = (value: unknown): value is Goal => {
  if (typeof value !== 'object' || value === null) return false
  const g = value as Record<string, unknown>
  return (
    typeof g.id === 'string' &&
    typeof g.name === 'string' &&
    typeof g.themeColor === 'string' &&
    GOAL_THEME_COLORS.includes(g.themeColor) &&
    (g.riskLevel === undefined ||
      (typeof g.riskLevel === 'string' &&
        GOAL_RISK_LEVELS.includes(g.riskLevel as GoalRiskLevel))) &&
    typeof g.targetAmount === 'number' &&
    Number.isFinite(g.targetAmount) &&
    g.targetAmount > 0 &&
    typeof g.targetDate === 'string' &&
    isValidISODate(g.targetDate) &&
    typeof g.currentSavings === 'number' &&
    Number.isFinite(g.currentSavings) &&
    g.currentSavings >= 0 &&
    typeof g.expectedReturnPct === 'number' &&
    Number.isFinite(g.expectedReturnPct) &&
    g.expectedReturnPct >= 0 &&
    g.expectedReturnPct <= 30 &&
    typeof g.inflationPct === 'number' &&
    Number.isFinite(g.inflationPct) &&
    g.inflationPct >= 0 &&
    g.inflationPct <= 20
  )
}

// Normalises the persisted goal list: keeps only well-formed goals, so a
// hand-edited or truncated value can never poison the plans.
export const normalizeGoals = (value: unknown): Goal[] =>
  Array.isArray(value) ? value.filter(isWellFormedGoal) : []