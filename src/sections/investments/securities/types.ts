// Securities section: unit-based holdings (stocks and mutual funds) with
// per-transaction prices/NAV.

// What a securities transaction does to the holding: 'buy' adds units (money
// leaves a bank or broker account, or nothing moves at all for an initial
// entry); 'redeem' removes units and pays out to a bank or broker account.
export type SecurityKind = 'buy' | 'redeem'

export interface SecurityTransaction {
  id: string
  date: string // ISO YYYY-MM-DD
  kind: SecurityKind
  units: number // > 0
  unitPrice: number // share price or NAV, > 0; extra charges are ignored
  accountIdFrom: string | null // buy: bank/broker the money came from; null = no transaction
  accountIdTo: string // redeem: bank/broker the money went to; '' for a buy
  sipId?: string | null // buy funded by a mutual-fund SIP action: the id of that
  // cash-flow action. The SIP action already deducted the money from the bank
  // account, so these buys carry no funding account (no double count).
}

// The tax category of a mutual-fund holding — it decides which section of
// the Tax page the fund's gains are reported under. Only meaningful for
// mutual funds; absent on records saved before the field existed, and
// treated as 'equity' everywhere.
export type FundCategory = 'equity' | 'debt' | 'gold'

// A stock or mutual-fund holding: value comes entirely from its transactions.
// Currency lives on the holding itself (one currency per security); buys and
// redeems do not carry a per-transaction currency.
export interface SecurityInvestment {
  id: string
  type: 'stock' | 'mutual_fund'
  name: string
  currency: string
  transactions: SecurityTransaction[]
  fundCategory?: FundCategory // mutual funds only
}

export interface AddSecurityPayload {
  type: 'stock' | 'mutual_fund'
  name: string
  currency: string
  // Mutual funds only; defaults to 'equity' when omitted.
  fundCategory?: FundCategory
}

export interface AddSecurityTransactionPayload {
  date: string // ISO YYYY-MM-DD
  kind: SecurityKind
  units: number // > 0
  unitPrice: number // share price or NAV, > 0
  accountIdFrom: string | null // buy: bank/broker, or null for no transaction
  accountIdTo: string // redeem: bank/broker; '' for a buy
}

// Store methods the securities kind exposes to the UI.
export interface SecuritiesApi {
  addSecurity: (payload: AddSecurityPayload) => SecurityInvestment
  recordSecurityTransaction: (
    investmentId: string,
    payload: AddSecurityTransactionPayload,
  ) => SecurityTransaction | null
  removeSecurityTransaction: (
    investmentId: string,
    transactionId: string,
  ) => void
  // Record the purchase a mutual-fund SIP bought once the NAV is known:
  // units = SIP amount ÷ NAV, recorded as a buy with no funding account (the
  // SIP action already moved the money). Returns null and sets the store
  // error when the SIP or its NAV is invalid.
  recordSipPurchase: (actionId: string, nav: number) => SecurityTransaction | null
}