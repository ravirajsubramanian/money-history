// Bonds section: face-value bond holdings with coupons and transactions.

// How often the coupon on a bond is paid. Informational and hint-only for
// now: coupons are recorded explicitly, never auto-generated.
export type CouponFrequency = 'yearly' | 'half_yearly' | 'quarterly'

// What a bond transaction does:
// - 'buy'      add face-value units (money leaves a bank account)
// - 'redeem'   remove units at maturity or early (money paid to a bank
//              account at face value)
// - 'coupon'   periodic interest received (no unit change; money paid to a
//              bank account). Coupon amounts are user-entered — accrual is
//              not modelled.
export type BondKind = 'buy' | 'redeem' | 'coupon'

export interface BondTransaction {
  id: string
  date: string // ISO YYYY-MM-DD
  kind: BondKind
  units: number // face-value units; > 0 for buy/redeem, 0 for coupon
  unitPrice: number // buy price per unit; 0 for redeem/coupon in v1
  // The bank account involved: for a buy, where the money came from;
  // for redeem/coupon, where it went to. Bonds are always tied to a bank
  // account (as with FDs), so this is never ''.
  accountIdTo: string
  // Cash moved by this transaction, positive. Buy: units × unitPrice.
  // Redeem: units × face value. Coupon: the interest received (entered by
  // the user, so all cash movements stay explicit and verifiable). Balance
  // computations read this field instead of re-deriving anything.
  amount: number
}

// A bond holding: face-value units with a coupon rate and a maturity date,
// like an FD with periodic interest. Value is units × face value; coupon
// accrual is not modelled.
export interface BondInvestment {
  id: string
  type: 'bond'
  name: string
  currency: string
  faceValuePerUnit: number // e.g. 1000, > 0
  couponRatePct: number // annual coupon %, 0 allowed
  couponFrequency: CouponFrequency // informational + hint only
  issueDate: string // ISO YYYY-MM-DD
  maturityDate: string // ISO YYYY-MM-DD
  issuer: string // e.g. company/govt name; informational
  transactions: BondTransaction[]
}

export interface AddBondPayload {
  name: string
  currency: string
  issuer: string
  faceValuePerUnit: number
  couponRatePct: number
  couponFrequency: CouponFrequency
  issueDate: string
  maturityDate: string
  // Bank account the initial buy is funded from.
  fundingAccountId: string
  initialUnits: number
  initialUnitPrice: number
}

export interface AddBondTransactionPayload {
  date: string
  kind: BondKind
  units: number // buy/redeem: face-value units > 0; coupon: ignored
  unitPrice: number // buy: price per unit; redeem/coupon: ignored
  accountIdTo: string // see BondTransaction.accountIdTo
  amount: number // coupon only: interest received; buy/redeem: ignored
}

// Store methods the bonds kind exposes to the UI.
export interface BondsApi {
  addBond: (payload: AddBondPayload) => BondInvestment
  recordBondTransaction: (
    investmentId: string,
    payload: AddBondTransactionPayload,
  ) => BondTransaction
  removeBondTransaction: (investmentId: string, transactionId: string) => void
}