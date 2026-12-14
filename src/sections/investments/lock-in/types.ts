// Lock-in schemes section: government schemes (PPF and SSY) modelled like
// FDs but with a fixed lock-in term set by the scheme.
export interface PpfInvestment {
  id: string
  type: 'ppf'
  name: string
  currency: string
  principal: number // total deposited, > 0
  fundingAccountId: string // bank account the investment was funded from
  startDate: string // ISO YYYY-MM-DD, the lock-in anchor
  maturityDate: string // ISO YYYY-MM-DD, derived: start + the scheme's lock-in
  interestRatePct: number | null // annual interest rate in %, optional
}

export interface SsyInvestment {
  id: string
  type: 'ssy'
  name: string
  currency: string
  principal: number // total deposited, > 0
  fundingAccountId: string // bank account the investment was funded from
  startDate: string // ISO YYYY-MM-DD, the lock-in anchor
  maturityDate: string // ISO YYYY-MM-DD, derived: start + the scheme's lock-in
  interestRatePct: number | null // annual interest rate in %, optional
}

export type LockInInvestment = PpfInvestment | SsyInvestment

// PPF / SSY payload; the maturity date is derived from the scheme's lock-in
// (see LOCK_IN_YEARS in config.ts), so it is not entered.
export interface AddLockInInvestmentPayload {
  type: 'ppf' | 'ssy'
  name: string
  currency: string
  principal: number
  fundingAccountId: string
  startDate: string
  interestRatePct: number | null
}

// Store methods the lock-in schemes expose to the UI.
export interface LockInApi {
  addLockInInvestment: (payload: AddLockInInvestmentPayload) => LockInInvestment
  updateLockInInvestment: (id: string, payload: AddLockInInvestmentPayload) => void
}