// Tax section: capital gains and slab-rate tax per financial year
// (April–March). Income tax on salary is assumed already paid — only
// capital gains realised from transactions recorded in this app are taxed
// here. Bonds are excluded: their cost basis is not modelled yet (see
// AGENTS.md), so a bond redemption cannot yield a trustworthy gain.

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

// User-chosen tax settings: the regime and the current marginal slab rate
// applied to realised capital gains.
export interface TaxSettings {
  regime: TaxRegime
  slabRatePct: number // 0–100
  advanceTaxes: AdvanceTaxPayment[]
}

// One row of the per-financial-year report.
export interface TaxYearReport {
  financialYear: string // 'YYYY-YY'
  capitalGains: number // realised gains from redemptions / sales in the year
  taxOnGains: number // capitalGains × slabRatePct / 100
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
}