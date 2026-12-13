// Reports section: financial-year-wise views of cash flow, investments and
// net worth. Everything is derived from the existing store on render — there
// is no persisted report state, so this section has no store API.

// The outflow buckets a cash-flow action falls into. Salary is income; every
// other action type maps to exactly one bucket. Note on conventions: a
// credit-bill month shows the billed amount under 'creditBills' and paying
// the bill off shows under 'transfers' (payoffs are transfers in this app's
// model), and internal account-to-account transfers count under 'transfers'
// too — the buckets mirror how money is recorded, not a spend classification.
// A mutual-fund SIP action is an investment outflow ('investments'); a
// donation is a payment to an external cause ('payments'); a loan repayment
// is a payment against an obligation outside the tracked accounts
// ('payments'). The SIP's later
// NAV purchase carries no funding account, so it is never double-counted.
export type OutflowCategory =
  | 'transfers'
  | 'creditBills'
  | 'payments'
  | 'investments'

export interface MonthSummary {
  month: string // 'YYYY-MM'
  income: number // Σ salary amounts this month
  outflowByCategory: {
    transfers: number // transfer actions
    creditBills: number // credit-bill actions, at the billed (positive) amount
    payments: number // payments to external payees and loan repayments
    investments: number // money leaving accounts into investments (net)
  }
}

export interface FiscalYearReport {
  fy: string // '2025-2026'
  months: MonthSummary[] // one per FY month, April first
  totals: {
    income: number
    transfers: number
    creditBills: number
    payments: number
    investments: number
  }
  netWorthSeries: { month: string; value: number }[] // month-end, via netWorthAsOf
}