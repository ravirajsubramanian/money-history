// Tax section: capital gains and slab-rate tax per financial year
// (April–March). Income tax on salary is assumed already paid — only
// capital gains realised from transactions recorded in this app, plus the
// manually entered gains this section collects (foreign stocks, intraday,
// other interest/gains), are taxed here. Bonds are excluded: their cost
// basis is not modelled yet (see AGENTS.md), so a bond redemption cannot
// yield a trustworthy gain.

// The tax regime the user files under. The regime is a preference only —
// the slab rate the user enters is what the estimate applies.
export type TaxRegime = 'old' | 'new'

// One advance-tax payment against a financial year. Several payments can be
// recorded for the same year; the report sums them.
export interface AdvanceTaxPayment {
  id: string
  financialYear: string // 'YYYY-YY', e.g. '2025-26'
  amount: number // > 0
  notes: string // free-form
}

export type ManualGainKind = 'foreign_stock' | 'intraday' | 'other'

// A manually entered gain the app cannot derive from its records. The kind
// decides how the amount is taxed:
// - 'foreign_stock': a holding-period split entered by the user — the
//   short-term part (held under 2 years) is taxed at the slab rate and the
//   long-term part (2 years or more) at a flat 20%. Amounts are INR only
//   (no conversion is modelled yet).
// - 'intraday': intraday trading gains, taxed at the slab rate.
// - 'other': other interest/gains, at the tax rate the user enters.
// Amounts may be negative (a loss); losses are never taxed and are set off
// against profits within the same financial year.
export type ManualGain =
  | {
      id: string
      financialYear: string // 'YYYY-YY'
      kind: 'foreign_stock'
      shortTerm: number // signed; held under 2 years
      longTerm: number // signed; held 2 years or more
    }
  | {
      id: string
      financialYear: string
      kind: 'intraday'
      amount: number // signed
    }
  | {
      id: string
      financialYear: string
      kind: 'other'
      label: string // what the interest/gain is
      amount: number // signed
      taxRatePct: number // 0–100, user-entered
    }

export type AddManualGainPayload =
  | {
      kind: 'foreign_stock'
      financialYear: string
      shortTerm: number
      longTerm: number
    }
  | { kind: 'intraday'; financialYear: string; amount: number }
  | {
      kind: 'other'
      financialYear: string
      label: string
      amount: number
      taxRatePct: number
    }

// User-chosen tax settings: the regime, the current marginal slab rate
// applied to the slab-taxed gains, the advance-tax payments and the manual
// gain entries.
export interface TaxSettings {
  regime: TaxRegime
  slabRatePct: number // 0–100
  advanceTaxes: AdvanceTaxPayment[]
  manualGains: ManualGain[]
}

// One row of the per-financial-year gains breakdown: a single bucket (a
// section of the report) with its signed amount.
export interface TaxBucketRow {
  key: string // stable within the year, e.g. 'stock_st', 'other:<id>'
  section: string // 'Stocks', 'Mutual funds — equity', …
  detail: string // 'Short term (STCG)', 'Intraday', …
  amount: number // signed — negative means a loss
  rateLabel: string // how the bucket is taxed, e.g. 'Slab (30%)', '20%'
}

// One row of the per-financial-year report. The taxable columns are after
// the set-off of losses within the year; the tax columns are the slab-rate
// tax on the gains, the flat rate on foreign long-term gains, and the
// user-entered rates on the other entries.
export interface TaxYearReport {
  financialYear: string // 'YYYY-YY'
  buckets: TaxBucketRow[] // display rows, newest year first overall
  taxableShortTerm: number // slab-taxed short-term gains after set-off
  taxableLongTerm: number // slab-taxed long-term gains after set-off
  otherTaxable: number // foreign long-term + intraday + other entries, clamped at 0
  capitalGains: number // signed sum of every bucket's amount
  taxOnGains: number // total tax across all buckets
  advanceTax: number // advance tax recorded against the year
  balance: number // taxOnGains − advanceTax; negative means overpaid
}

export interface UpdateTaxSettingsPayload {
  regime: TaxRegime
  slabRatePct: number
}

export interface RecordAdvanceTaxPayload {
  financialYear: string // 'YYYY-YY'
  amount: number // > 0
  notes: string
}

// Store methods the tax section exposes to the UI.
export interface TaxApi {
  tax: TaxSettings
  updateTaxSettings: (payload: UpdateTaxSettingsPayload) => void
  recordAdvanceTax: (
    payload: RecordAdvanceTaxPayload,
  ) => AdvanceTaxPayment | null
  removeAdvanceTax: (id: string) => void
  addManualGain: (payload: AddManualGainPayload) => ManualGain | null
  removeManualGain: (id: string) => void
}
