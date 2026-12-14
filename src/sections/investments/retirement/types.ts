// Retirement schemes section: EPF and NPS, funded from a bank account and
// valued at the total deposited principal, with no derived maturity date.
export interface EpfInvestment {
  id: string
  type: 'epf'
  name: string
  currency: string
  principal: number // total deposited, > 0
  fundingAccountId: string // bank account the investment was funded from
  startDate: string // ISO YYYY-MM-DD, when contributions started
  interestRatePct: number | null // annual interest rate in %, optional
}

export interface NpsInvestment {
  id: string
  type: 'nps'
  name: string
  currency: string
  principal: number // total deposited, > 0
  fundingAccountId: string // bank account the investment was funded from
  startDate: string // ISO YYYY-MM-DD, when contributions started
  interestRatePct: number | null // annual interest rate in %, optional
}

export type RetirementInvestment = EpfInvestment | NpsInvestment

// EPF / NPS payload; like PPF / SSY but no maturity date is derived — EPF
// has no fixed statutory term and NPS locks in until age 60, which is not
// tracked (see LOCK_IN_YEARS in config.ts for the lock-in schemes).
export interface AddRetirementInvestmentPayload {
  type: 'epf' | 'nps'
  name: string
  currency: string
  principal: number
  fundingAccountId: string
  startDate: string
  interestRatePct: number | null
}

// Store methods the retirement schemes expose to the UI.
export interface RetirementApi {
  addRetirementInvestment: (
    payload: AddRetirementInvestmentPayload,
  ) => RetirementInvestment
  updateRetirementInvestment: (
    id: string,
    payload: AddRetirementInvestmentPayload,
  ) => void
}