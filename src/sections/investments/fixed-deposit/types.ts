// Fixed-deposit section: a lump-sum deposit funded from a bank account.
export interface FixedDepositInvestment {
  id: string
  type: 'fixed_deposit'
  name: string
  currency: string
  principal: number // amount invested, > 0
  fundingAccountId: string // bank account the investment was funded from
  brokerAccountId: string | null // optional broker account
  startDate: string // ISO YYYY-MM-DD
  maturityDate: string // ISO YYYY-MM-DD
  interestRatePct: number | null // annual interest rate in %, optional
  interestPayout: InterestPayout
  maturityHandling: MaturityHandling
}

// How the interest on a fixed deposit is paid during the term. Also used by
// recurring deposits, which share the FD's interest properties.
export type InterestPayout =
  | 'monthly' // interest is credited to the owner periodically
  | 'on_maturity' // interest accrues and is settled at maturity

// What happens to a fixed deposit when it matures. Also used by recurring
// deposits, which share the FD's maturity properties.
export type MaturityHandling =
  | 'reinvest_all' // renew principal + interest together
  | 'reinvest_principal' // renew the principal; pay the interest out
  | 'credit_to_savings' // pay out the whole maturity amount to a savings account

// Fixed-deposit payload only; stocks and mutual funds are created with
// addSecurity and then transacted one buy/redeem at a time.
export interface AddInvestmentPayload {
  type: 'fixed_deposit'
  name: string
  currency: string
  principal: number
  fundingAccountId: string
  brokerAccountId: string | null
  startDate: string
  maturityDate: string
  interestRatePct: number | null
  interestPayout: InterestPayout
  maturityHandling: MaturityHandling
}

// Store methods the fixed-deposit kind exposes to the UI.
export interface FixedDepositApi {
  addInvestment: (payload: AddInvestmentPayload) => FixedDepositInvestment
  updateInvestment: (id: string, payload: AddInvestmentPayload) => void
}