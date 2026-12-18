// Tools section: standalone tools that are deliberately not connected to
// the rest of the app's records. The first tool is the advance-tax
// calculator (issue #55): income inputs the user enters by hand, taxed by
// a simplified estimate, with all inputs saved in the store.

// The keys of every entry-list category of the input set.
export type CalculatorCategoryKey =
  | 'bankInterest'
  | 'dividends'
  | 'equityShortTerm'
  | 'equityLongTerm'
  | 'goldEtfShortTerm'
  | 'goldEtfLongTerm'
  | 'debtFunds'
  | 'advanceTaxPaid'

// One calculator entry: a named amount. The name is an optional reference
// detail (bank name, dividend payer, fund name, …) that never affects the
// computation — only the amount does.
export interface CalculatorEntry {
  id: string
  name: string // optional, may be ''
  amount: number // >= 0
}

// The categories of income the calculator taxes. Every list holds any
// number of entries the user adds; the estimate sums each category.
export interface AdvanceTaxCalculatorInputs {
  // Marginal slab rate applied to slab-rate income, one of the options in
  // SLAB_RATE_OPTIONS (0 to 30 in 5% steps).
  slabRatePct: number
  // Taxed at the slab rate: bank / deposit interest.
  bankInterest: CalculatorEntry[]
  // Taxed at the slab rate: dividends.
  dividends: CalculatorEntry[]
  // Equity short-term capital gains — taxed at a flat 20%.
  equityShortTerm: CalculatorEntry[]
  // Equity long-term capital gains — taxed at 12.5% over the exemption.
  equityLongTerm: CalculatorEntry[]
  // Gold ETF short-term gains (held within 1 year) — slab rate.
  goldEtfShortTerm: CalculatorEntry[]
  // Gold ETF long-term gains (held over 1 year) — 12.5% with no
  // exemption (the ₹1,25,000 exemption is equity-only).
  goldEtfLongTerm: CalculatorEntry[]
  // Debt-fund gains — slab rate at every holding period.
  debtFunds: CalculatorEntry[]
  // Advance tax already paid for the year — subtracted from the estimate.
  advanceTaxPaid: CalculatorEntry[]
}

// The per-category breakdown of one calculator run, from total earnings to
// what is left to pay after the advance tax already paid. The category
// subtotals are shown as their own rows so every entered source stays
// traceable in the results.
export interface AdvanceTaxEstimate {
  // Per-category subtotals of the entered amounts.
  bankInterest: number
  dividends: number
  goldEtfShortTerm: number
  debtFunds: number
  equityLongTerm: number
  goldEtfLongTerm: number
  // Income taxed at the slab rate: interest + dividends + gold ETF
  // short-term + debt funds.
  slabIncome: number
  taxOnSlabIncome: number // slabIncome × slabRatePct / 100
  equityShortTermGains: number
  taxOnEquityShortTerm: number // × 20%
  longTermGains: number // equity long-term + gold ETF long-term
  ltcgExemptionApplied: number // the exemption actually used (≤ equity base)
  taxableLongTerm: number // long-term gains above the exemption
  taxOnLongTerm: number // taxableLongTerm × 12.5%
  totalEarnings: number // every income category summed
  totalTax: number // the three tax components summed
  advanceTaxPaid: number
  // totalTax − advanceTaxPaid; negative means overpaid.
  balance: number
}

// The current-phase risk level of a goal (issue #57): how aggressively
// the money for the goal is assumed to be invested right now. An optional
// reference detail — the plan is computed without it.
export type GoalRiskLevel = 'low' | 'medium' | 'high'

// One goal of the goal-based investing calculator. Everything on a goal is
// an input the user enters — the calculator is standalone and reads nothing
// from the app's other records.
export interface Goal {
  id: string
  name: string
  // Hex colour from GOAL_THEME_COLORS that the goal's theme uses.
  themeColor: string
  // Optional current-phase risk reference detail; may be unset.
  riskLevel?: GoalRiskLevel
  // The amount the goal needs, in today's money (₹, > 0).
  targetAmount: number
  // ISO date the goal must be reached by (must be in the future).
  targetDate: string
  // What has already been saved towards the goal (₹, >= 0).
  currentSavings: number
  // Expected annual return on the investments (%, 0–30).
  expectedReturnPct: number
  // Expected annual inflation applied to the target (%, 0–20).
  inflationPct: number
}

// The payload of adding or editing a goal (the id is assigned by the
// section, never by the caller).
export interface AddGoalPayload {
  name: string
  themeColor: string
  // Optional: the form may leave the risk level unset.
  riskLevel?: GoalRiskLevel
  targetAmount: number
  targetDate: string
  currentSavings: number
  expectedReturnPct: number
  inflationPct: number
}

// The per-goal calculation of one goal: from the inflation-adjusted target
// down to the monthly investment needed to close the gap by the target
// date. Everything is derived on render — nothing here is persisted.
export interface GoalPlan {
  months: number
  // True when the target date is today or earlier — the goal is reached
  // and the plan stops. A goal less than a calendar month from its future
  // date has months === 0 without being expired: its shortfall is funded
  // immediately instead of by instalments.
  expired: boolean
  // targetAmount grown by inflation up to the target date.
  inflationAdjustedTarget: number
  // currentSavings grown by the expected return up to the target date.
  futureValueOfSavings: number
  // What is still missing: the adjusted target less the savings' future
  // value, never below zero.
  shortfall: number
  // The monthly investment (SIP) that closes the shortfall, 0 when the
  // savings already cover the target.
  monthlyInvestment: number
  monthlyInvestmentTotal: number // monthlyInvestment × months
  expectedReturns: number // projected growth above what is invested
  projectedTotal: number // futureValueOfSavings + the investment's future value
}

// Store methods the tools section exposes to the UI.
export interface ToolsApi {
  tools: ToolsState
  // Replaces the whole saved calculator input set and persists it.
  saveAdvanceTaxCalculator: (inputs: AdvanceTaxCalculatorInputs) => void
  // Adds a goal, validates it, and persists it.
  addGoal: (payload: AddGoalPayload) => Goal
  // Edits a goal in place, validating the same rules plus existence.
  updateGoal: (id: string, payload: AddGoalPayload) => void
  // Removes a goal (the UI confirms first); keeps its undo record.
  removeGoal: (id: string) => void
}

// The persisted tools state.
export interface ToolsState {
  advanceTaxCalc: AdvanceTaxCalculatorInputs
  goals: Goal[]
}