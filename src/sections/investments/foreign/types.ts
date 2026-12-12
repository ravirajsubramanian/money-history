// Foreign-holdings section: RSU grants and foreign investments held in
// foreign currency, valued by a manually entered amount.
export interface RsuInvestment {
  id: string
  type: 'rsu'
  name: string
  currency: string
  currentValue: number // user-entered value in the holding's currency, > 0 at creation
}

export interface ForeignInvestment {
  id: string
  type: 'foreign_investment'
  name: string
  currency: string
  currentValue: number // user-entered value in the holding's currency, > 0 at creation
}

export type ForeignHoldingInvestment = RsuInvestment | ForeignInvestment

// RSU / foreign-investment payload. The value is entered manually in the
// holding's currency; there is no funding account and no transaction.
export interface AddForeignHoldingPayload {
  type: 'rsu' | 'foreign_investment'
  name: string
  currency: string // one of SUPPORTED_CURRENCIES
  currentValue: number // > 0
}

// Store methods the foreign-holdings kind exposes to the UI.
export interface ForeignApi {
  addForeignHolding: (payload: AddForeignHoldingPayload) => ForeignHoldingInvestment
  updateForeignHoldingValue: (id: string, currentValue: number) => void
}