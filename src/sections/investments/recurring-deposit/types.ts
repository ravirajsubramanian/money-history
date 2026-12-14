// Recurring-deposit section: an FD whose principal is paid in monthly
// instalments over the term.
import type { InterestPayout, MaturityHandling } from '../fixed-deposit/types'

// One recorded monthly deposit into a recurring deposit (RD). The deposit is
// recorded explicitly — like a bond transaction — so the holding's value only
// grows when money actually moved, never on schedule assumptions.
export interface RDDeposit {
  id: string
  date: string // ISO YYYY-MM-DD
  amount: number // > 0
}

// A recurring deposit: like a fixed deposit, but the principal is paid in
// monthly instalments over the term instead of in a lump sum. The maturity
// date is derived from the start date plus the term in months. Its value is
// the sum of the deposits recorded so far.
export interface RecurringDepositInvestment {
  id: string
  type: 'recurring_deposit'
  name: string
  currency: string
  monthlyAmount: number // scheduled deposit per month, > 0
  termMonths: number // number of monthly instalments over the term, > 0
  fundingAccountId: string // bank account the deposits are drawn from
  brokerAccountId: string | null // optional broker account (like an FD)
  startDate: string // ISO YYYY-MM-DD
  maturityDate: string // ISO YYYY-MM-DD, derived: start + termMonths
  interestRatePct: number | null // annual interest rate in %, optional
  interestPayout: InterestPayout
  maturityHandling: MaturityHandling
  deposits: RDDeposit[] // deposits actually recorded so far
}

// Recurring-deposit payload; the maturity date is derived from the start
// date plus the term in months, so it is not entered. Deposits are recorded
// one at a time afterwards with recordRDDeposit.
export interface AddRecurringDepositPayload {
  name: string
  currency: string
  monthlyAmount: number // > 0
  termMonths: number // positive integer
  fundingAccountId: string
  brokerAccountId: string | null
  startDate: string
  interestRatePct: number | null
  interestPayout: InterestPayout
  maturityHandling: MaturityHandling
}

// One monthly deposit. The date must fall within the RD's term window
// (start date to maturity date) and the number of deposits can never exceed
// termMonths — validateRDDeposit enforces both.
export interface AddRDDepositPayload {
  date: string // ISO YYYY-MM-DD
  amount: number // > 0
}

// Store methods the recurring-deposit kind exposes to the UI.
export interface RecurringDepositApi {
  addRecurringDeposit: (
    payload: AddRecurringDepositPayload,
  ) => RecurringDepositInvestment
  updateRecurringDeposit: (
    id: string,
    payload: AddRecurringDepositPayload,
  ) => void
  recordRDDeposit: (
    investmentId: string,
    payload: AddRDDepositPayload,
  ) => RDDeposit
  removeRDDeposit: (investmentId: string, depositId: string) => void
}