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

// Investments are assets tracked independently of bank accounts: fixed
// deposits (emergency fund), bonds, unit-based securities (stocks and mutual
// funds) with per-transaction prices/NAV, physical gold held as a collection
// of coins/jewellery items, and real-estate properties.
export type InvestmentType =
  | 'fixed_deposit'
  | 'recurring_deposit'
  | 'bond'
  | 'stock'
  | 'mutual_fund'
  | 'gold'
  | 'ppf'
  | 'ssy'
  | 'epf'
  | 'nps'
  | 'real_estate'
  | 'rsu'
  | 'foreign_investment'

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

// ---- Recurring deposit ----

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
export interface RecurringDepositInvestment extends InvestmentBase {
  type: 'recurring_deposit'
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
export interface BondInvestment extends InvestmentBase {
  type: 'bond'
  faceValuePerUnit: number // e.g. 1000, > 0
  couponRatePct: number // annual coupon %, 0 allowed
  couponFrequency: CouponFrequency // informational + hint only
  issueDate: string // ISO YYYY-MM-DD
  maturityDate: string // ISO YYYY-MM-DD
  issuer: string // e.g. company/govt name; informational
  transactions: BondTransaction[]
}

// ---- Physical gold ----

// Gold purity levels covered by the rate table in config.ts (karats).
export type GoldKarat = 24 | 22 | 18 | 14

// The kind of physical item held.
export type GoldItemForm = 'coin' | 'jewellery'

// A recorded sale of a gold item. Selling is an edit of the item (not a
// deletion): the sale record keeps what was received and where, and the
// item stops counting towards net worth.
export interface GoldSale {
  date: string // ISO YYYY-MM-DD
  accountId: string // bank account the proceeds were paid into
  amount: number // cash actually received, > 0
}

// One coin or piece of jewellery. Its value is weight × the current rate
// for its karat; purchase attributes (date, price, notes) are stored for
// reference only and never affect the value.
export interface GoldItem {
  id: string
  name: string
  form: GoldItemForm
  karat: GoldKarat
  weightGrams: number // > 0
  purchaseDate: string // ISO YYYY-MM-DD, '' when unknown
  purchasePrice: number | null // amount paid, for reference only
  notes: string // free-form
  sold: GoldSale | null // set when the item was sold
}

// A physical-gold holding: the collection of items the user owns. Value is
// the sum of the unsold items, each at its weight × the rate for its karat.
export interface GoldInvestment extends InvestmentBase {
  type: 'gold'
  items: GoldItem[]
}

// ---- Government lock-in schemes (PPF and SSY) ----

// Public fixed-income schemes modelled like FDs — funded from a bank
// account, valued at the total deposited principal — but with a fixed lock-in
// term set by the scheme (15 years for PPF, 21 for SSY) rather than a user-
// chosen maturity date. The two schemes are separate interfaces (rather than
// one with a 'ppf' | 'ssy' discriminant) so `inv.type === 'ppf'` narrows
// like every other investment kind.
interface LockInScheme extends InvestmentBase {
  principal: number // total deposited, > 0
  fundingAccountId: string // bank account the investment was funded from
  startDate: string // ISO YYYY-MM-DD, the lock-in anchor
  maturityDate: string // ISO YYYY-MM-DD, derived: start + the scheme's lock-in
  interestRatePct: number | null // annual interest rate in %, optional
}

export interface PpfInvestment extends LockInScheme {
  type: 'ppf'
}

export interface SsyInvestment extends LockInScheme {
  type: 'ssy'
}

// ---- Retirement schemes (EPF and NPS) ----

// Retirement schemes funded from a bank account and valued at the total
// deposited principal — like the lock-in schemes above — but with no derived
// maturity date: EPF has no fixed statutory term, and NPS locks in until age
// 60, which the app does not track. Separate interfaces (rather than one with
// an 'epf' | 'nps' discriminant) so `inv.type === 'epf'` narrows like every
// other investment kind; the shared fields live on RetirementScheme.
interface RetirementScheme extends InvestmentBase {
  principal: number // total deposited, > 0
  fundingAccountId: string // bank account the investment was funded from
  startDate: string // ISO YYYY-MM-DD, when contributions started
  interestRatePct: number | null // annual interest rate in %, optional
}

export interface EpfInvestment extends RetirementScheme {
  type: 'epf'
}

export interface NpsInvestment extends RetirementScheme {
  type: 'nps'
}

// A stock or mutual-fund holding: value comes entirely from its transactions.
// Currency lives on the holding itself (one currency per security); buys and
// redeems do not carry a per-transaction currency.
export interface SecurityInvestment extends InvestmentBase {
  type: 'stock' | 'mutual_fund'
  transactions: SecurityTransaction[]
}

// A real-estate holding. Only the buying value ever counts towards net
// worth: the value never grows on assumptions without a transaction — only
// an explicit user edit (updateRealEstateValue) changes it. Purchases may
// optionally draw from a bank account; a null funding account means the
// property was bought with no tracked transaction (e.g. owned before
// tracking started).
export interface RealEstateInvestment extends InvestmentBase {
  type: 'real_estate'
  yieldsIncome: boolean // gives rent/returns, or is held without income
  location: string // free-form: city, address, society…
  purchasePrice: number // what was paid, > 0; never changes after creation
  purchaseDate: string // ISO YYYY-MM-DD
  currentValue: number // user-editable; starts at purchasePrice, >= 0
  fundingAccountId: string | null // bank the buy came from; null = no transaction
  notes: string // free-form
}

// ---- RSUs and foreign investments ----

// Holdings in foreign-currency stocks/ETFs — an RSU grant or a foreign
// investment — whose value is entered manually by the user and stored in the
// holding's own currency (USD, GBP, EUR, AED, JPY, …). There is no funding
// account, no transaction history and no derived maturity: the value only
// changes through an explicit edit (updateForeignHoldingValue). Amounts are
// stored as-is and are not converted to the app currency anywhere yet.
interface ForeignHolding extends InvestmentBase {
  currentValue: number // user-entered value in the holding's currency, > 0 at creation
}

export interface RsuInvestment extends ForeignHolding {
  type: 'rsu'
}

export interface ForeignInvestment extends ForeignHolding {
  type: 'foreign_investment'
}

export type Investment =
  | FixedDepositInvestment
  | RecurringDepositInvestment
  | BondInvestment
  | SecurityInvestment
  | GoldInvestment
  | PpfInvestment
  | SsyInvestment
  | EpfInvestment
  | NpsInvestment
  | RealEstateInvestment
  | RsuInvestment
  | ForeignInvestment

export type LockInInvestment = PpfInvestment | SsyInvestment
export type RetirementInvestment = EpfInvestment | NpsInvestment
export type ForeignHoldingInvestment = RsuInvestment | ForeignInvestment

// ---- Debts (liabilities, separate entities from accounts) ----

// The kind of debt. Credit cards are modelled as accounts (they carry bills
// and get paid off with transfers) and are listed in the Debts section, so a
// separate 'credit_card' debt category is deliberately absent — modelling the
// same card twice would subtract the liability from net worth twice.
export type DebtCategory = 'mortgage' | 'loan'

// A part or full repayment of a debt. Recorded so the debt's outstanding
// balance can be reconstructed at any point in time (historical reports).
export interface DebtPayment {
  id: string
  date: string // ISO YYYY-MM-DD
  amount: number // positive; amount actually repaid
  kind: 'part' | 'full' // 'full' when the payment cleared the balance
  notes: string
}

export interface Debt {
  id: string
  name: string
  category: DebtCategory
  currency: string
  originalAmount: number // what was owed at the start, > 0
  startDate: string // ISO YYYY-MM-DD
  emiAmount: number | null // fixed monthly instalment, or null = no EMI.
  // Informational only for now: recorded and displayed, not used in any
  // computation (EMIs are not auto-deducted yet).
  notes: string // free-form: account numbers, mortgage details, location…
  payments: DebtPayment[]
}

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
  debts: Debt[]
}

/** The lists net worth is computed from. A named snapshot object (rather than
** parallel positional parameters) so a caller can never silently omit one of
** the inputs and get a wrong number. */
export interface WorthSnapshot {
  accounts: Account[]
  actions: Action[]
  investments: Investment[]
  debts: Debt[]
}

/** A record of the last destructive operation, so the UI can offer undo. */
export type DeletedRef =
  | { kind: 'action'; item: Action }
  | { kind: 'account'; item: Account; index: number }
  | { kind: 'template'; item: CashFlowTemplate }
  | { kind: 'repeat'; item: PendingRepeat }
  | { kind: 'investment'; item: Investment }
  | { kind: 'bond_transaction'; investmentId: string; item: BondTransaction; index: number }
  | { kind: 'rd_deposit'; investmentId: string; item: RDDeposit; index: number }
  | { kind: 'gold_item'; investmentId: string; item: GoldItem; index: number }
  | { kind: 'transaction'; investmentId: string; index: number; item: SecurityTransaction }
  | { kind: 'debt'; item: Debt; index: number }

/** Public store API returned by useStore. Returned object identity is stable
** across renders; its data fields are mutated in place on updates. */
export interface StoreApi {
  accounts: Account[]
  actions: Action[]
  templates: CashFlowTemplate[]
  investments: Investment[]
  debts: Debt[]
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
  addRecurringDeposit: (payload: AddRecurringDepositPayload) => Investment
  recordRDDeposit: (
    investmentId: string,
    payload: AddRDDepositPayload,
  ) => RDDeposit
  removeRDDeposit: (investmentId: string, depositId: string) => void
  addLockInInvestment: (payload: AddLockInInvestmentPayload) => Investment
  addRetirementInvestment: (
    payload: AddRetirementInvestmentPayload,
  ) => Investment
  removeInvestment: (id: string) => void
  addBond: (payload: AddBondPayload) => BondInvestment
  recordBondTransaction: (
    investmentId: string,
    payload: AddBondTransactionPayload,
  ) => BondTransaction
  removeBondTransaction: (investmentId: string, transactionId: string) => void
  addGold: (payload: AddGoldPayload) => GoldInvestment
  addGoldItem: (investmentId: string, payload: AddGoldItemPayload) => GoldItem
  updateGoldItem: (
    investmentId: string,
    itemId: string,
    payload: AddGoldItemPayload,
  ) => GoldItem
  sellGoldItem: (
    investmentId: string,
    itemId: string,
    payload: SellGoldItemPayload,
  ) => GoldSale
  removeGoldItem: (investmentId: string, itemId: string) => void
  addSecurity: (payload: AddSecurityPayload) => Investment
  recordSecurityTransaction: (
    investmentId: string,
    payload: AddSecurityTransactionPayload,
  ) => SecurityTransaction | null
  removeSecurityTransaction: (
    investmentId: string,
    transactionId: string,
  ) => void
  addRealEstate: (payload: AddRealEstatePayload) => Investment
  updateRealEstateValue: (id: string, currentValue: number) => void
  addForeignHolding: (payload: AddForeignHoldingPayload) => Investment
  updateForeignHoldingValue: (id: string, currentValue: number) => void
  addDebt: (payload: AddDebtPayload) => Debt
  removeDebt: (id: string) => void
  addDebtPayment: (
    debtId: string,
    payload: AddDebtPaymentPayload,
  ) => DebtPayment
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

export interface AddDebtPayload {
  name: string
  category: DebtCategory
  currency: string
  originalAmount: number
  startDate: string
  emiAmount: number | null
  notes: string
}

export interface AddDebtPaymentPayload {
  date: string
  amount: number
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

export interface AddGoldPayload {
  name: string
  currency: string
}

export interface AddGoldItemPayload {
  name: string
  form: GoldItemForm
  karat: GoldKarat
  weightGrams: number // > 0
  purchaseDate: string // '' when unknown
  purchasePrice: number | null // for reference only
  notes: string
}

export interface SellGoldItemPayload {
  date: string
  accountId: string // bank account the proceeds are paid into
  amount: number // cash received, > 0
}

export interface AddBondTransactionPayload {
  date: string
  kind: BondKind
  units: number // buy/redeem: face-value units > 0; coupon: ignored
  unitPrice: number // buy: price per unit; redeem/coupon: ignored
  accountIdTo: string // see BondTransaction.accountIdTo
  amount: number // coupon only: interest received; buy/redeem: ignored
}

export interface AddSecurityPayload {
  type: 'stock' | 'mutual_fund'
  name: string
  currency: string
}

export interface AddRealEstatePayload {
  name: string
  currency: string
  yieldsIncome: boolean
  location: string
  purchasePrice: number // > 0
  purchaseDate: string // ISO YYYY-MM-DD
  fundingAccountId: string | null // null = no transaction; '' is normalized to null
  notes: string
}

// RSU / foreign-investment payload. The value is entered manually in the
// holding's currency; there is no funding account and no transaction.
export interface AddForeignHoldingPayload {
  type: 'rsu' | 'foreign_investment'
  name: string
  currency: string // one of SUPPORTED_CURRENCIES
  currentValue: number // > 0
}

export interface AddSecurityTransactionPayload {
  date: string // ISO YYYY-MM-DD
  kind: SecurityKind
  units: number // > 0
  unitPrice: number // share price or NAV, > 0
  accountIdFrom: string | null // buy: bank/broker, or null for no transaction
  accountIdTo: string // redeem: bank/broker; '' for a buy
}
