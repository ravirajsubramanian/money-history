// Core data types for Money History

export type AccountType = 'savings' | 'credit_card' | 'broker'

export interface Account {
  id: string
  name: string
  bank: string
  accountType: AccountType
  currency: string
  openingBalance: number
}

// 'payment' pays an EXTERNAL payee (landlord, society association, a family
// member, …). Payees are not accounts: only the name captured on the
// transaction is stored, so there is nothing to keep in sync.
export type ActionType = 'salary' | 'transfer' | 'creditBill' | 'payment'

// ---- Investments (separate entities from accounts) ----

// Investments are assets tracked independently of bank accounts. The first
// kind is the fixed deposit (emergency fund); stocks and mutual funds are
// unit-based securities with per-transaction prices/NAV.
export type InvestmentType = 'fixed_deposit' | 'stock' | 'mutual_fund'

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
}

// How the interest on a fixed deposit is paid during the term.
export type InterestPayout =
  | 'monthly' // interest is credited to the owner periodically
  | 'on_maturity' // interest accrues and is settled at maturity

// What happens to a fixed deposit when it matures.
export type MaturityHandling =
  | 'reinvest_all' // renew principal + interest together
  | 'reinvest_principal' // renew the principal; pay the interest out
  | 'credit_to_savings' // pay out the whole maturity amount to a savings account

interface InvestmentBase {
  id: string
  type: InvestmentType
  name: string
  currency: string
}

export interface FixedDepositInvestment extends InvestmentBase {
  type: 'fixed_deposit'
  principal: number // amount invested, > 0
  fundingAccountId: string // bank account the investment was funded from
  brokerAccountId: string | null // optional broker account
  startDate: string // ISO YYYY-MM-DD
  maturityDate: string // ISO YYYY-MM-DD
  interestRatePct: number | null // annual interest rate in %, optional
  interestPayout: InterestPayout
  maturityHandling: MaturityHandling
}

// A stock or mutual-fund holding: value comes entirely from its transactions.
// Currency lives on the holding itself (one currency per security); buys and
// redeems do not carry a per-transaction currency.
export interface SecurityInvestment extends InvestmentBase {
  type: 'stock' | 'mutual_fund'
  transactions: SecurityTransaction[]
}

export type Investment = FixedDepositInvestment | SecurityInvestment

// repeatStatus bookkeeping. Only used for bookkeeping; balance / net-worth /
// delete consumers read type, amount and account ids and ignore this field.
export type ActionStatus = 'manual' | 'repeated' | 'auto'

export interface Action {
  id: string
  type: ActionType
  date: string // ISO YYYY-MM-DD
  amount: number
  currency: string
  accountIdFrom: string | null // null for salary (external source)
  accountIdTo: string // '' for a payment (the payee is external, not an account)
  sourceLabel: string // e.g. "Acme Corp" for salary, or "From X to Y" for transfer
  payee?: string // external payee name, only meaningful for type 'payment'
  notes: string
  status: ActionStatus
  templateId?: string | null // originating template, for repeated actions
}

// A reusable, parameterised description of one recurring action. Templates are
// NOT applied automatically; the user must "mark as paid" a generated repeat.
export type CashFlowTemplateStatus = 'active' | 'inactive'

export interface CashFlowTemplate {
  id: string
  type: ActionType
  amount: number
  currency: string
  accountIdFrom: string | null
  accountIdTo: string // '' for a payment
  sourceLabel: string
  payee?: string // external payee name, for type 'payment'
  notes: string
  dayOfMonth: number // 1..31 recurring anchor
  status: CashFlowTemplateStatus // per-month include/exclude
  lastRepeatDate: string | null // ISO YYYY-MM-DD, for duplicate guard
  dismissedMonths: string[] // 'YYYY-MM' months whose repeat the user dismissed
}

// A computed (not persisted) instance of a template for one month, awaiting the
// user to mark it paid.
export interface PendingRepeat {
  id: string
  date: string // ISO YYYY-MM-DD, DOM clamped to the target month
  type: ActionType
  amount: number
  currency: string
  accountIdFrom: string | null
  accountIdTo: string // '' for a payment
  sourceLabel: string
  payee?: string // external payee name, for type 'payment'
  notes: string
  templateId: string
  status: ActionStatus // 'auto' while pending
}

export interface Store {
  accounts: Account[]
  actions: Action[]
  templates: CashFlowTemplate[]
  investments: Investment[]
}

/** A record of the last destructive operation, so the UI can offer undo. */
export type DeletedRef =
  | { kind: 'action'; item: Action }
  | { kind: 'account'; item: Account; index: number }
  | { kind: 'template'; item: CashFlowTemplate }
  | { kind: 'repeat'; item: PendingRepeat }
  | { kind: 'investment'; item: Investment }
  | { kind: 'transaction'; investmentId: string; item: SecurityTransaction }

/** Public store API returned by useStore. Returned object identity is stable
** across renders; its data fields are mutated in place on updates. */
export interface StoreApi {
  accounts: Account[]
  actions: Action[]
  templates: CashFlowTemplate[]
  investments: Investment[]
  pendingRepeats: PendingRepeat[]
  viewedYearMonth: string // ISO YYYY-MM, the month the pending repeats are for
  netWorth: number
  error: string | null
  refresh: () => void
  addAccount: (payload: AddAccountPayload) => Account
  removeAccount: (id: string) => void
  addAction: (payload: AddActionPayload) => Action
  removeAction: (id: string) => void
  updateAction: (id: string, payload: AddActionPayload) => void
  moveAccount: (id: string, direction: 'up' | 'down') => void
  lastDeleted: DeletedRef | null
  undoDelete: () => void
  clearDeleted: () => void
  createTemplate: (payload: AddTemplatePayload) => CashFlowTemplate
  updateTemplate: (id: string, payload: AddTemplatePayload) => void
  markAsPaid: (repeat: PendingRepeat) => Action | null
  deletePendingRepeat: (repeat: PendingRepeat) => void
  setTemplateStatus: (id: string, status: CashFlowTemplateStatus) => void
  removeTemplate: (id: string) => void
  advanceMonth: (yearMonth: string) => void
  reset: () => void
  addInvestment: (payload: AddInvestmentPayload) => Investment
  removeInvestment: (id: string) => void
  addSecurity: (payload: AddSecurityPayload) => Investment
  recordSecurityTransaction: (
    investmentId: string,
    payload: AddSecurityTransactionPayload,
  ) => SecurityTransaction | null
  removeSecurityTransaction: (
    investmentId: string,
    transactionId: string,
  ) => void
}

export interface AddAccountPayload {
  name: string
  bank: string
  currency: string
  openingBalance: number
  accountType?: AccountType // defaults to 'savings'
}

export interface AddActionPayload {
  type: Action['type']
  date: string
  amount: number
  currency: string
  accountIdFrom: string | null
  accountIdTo: string // '' for a payment to an external payee
  sourceLabel: string
  payee?: string // external payee name, for type 'payment'
  notes: string
  status?: ActionStatus
}

export interface AddTemplatePayload {
  type: ActionType
  dayOfMonth: number
  amount: number
  currency: string
  accountIdFrom: string | null
  accountIdTo: string // '' for a payment to an external payee
  sourceLabel: string
  payee?: string // external payee name, for type 'payment'
  notes: string
}

// Fixed-deposit payloads only; stocks and mutual funds are created with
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

export interface AddSecurityPayload {
  type: 'stock' | 'mutual_fund'
  name: string
  currency: string
}

export interface AddSecurityTransactionPayload {
  date: string // ISO YYYY-MM-DD
  kind: SecurityKind
  units: number // > 0
  unitPrice: number // share price or NAV, > 0
  accountIdFrom: string | null // buy: bank/broker, or null for no transaction
  accountIdTo: string // redeem: bank/broker; '' for a buy
}
