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

// Store methods the tools section exposes to the UI.
export interface ToolsApi {
  tools: ToolsState
  // Replaces the whole saved calculator input set and persists it.
  saveAdvanceTaxCalculator: (inputs: AdvanceTaxCalculatorInputs) => void
}

// The persisted tools state. Only the calculator input exists for now.
export interface ToolsState {
  advanceTaxCalc: AdvanceTaxCalculatorInputs
}