import {
  Account,
  Action,
  ActionStatus,
  ActionType,
  AddActionPayload,
  AddAccountPayload,
  AddBondPayload,
  AddBondTransactionPayload,
  AddDebtPayload,
  AddDebtPaymentPayload,
  AddForeignHoldingPayload,
  AddGoldPayload,
  AddGoldItemPayload,
  AddInvestmentPayload,
  AddLockInInvestmentPayload,
  AddRDDepositPayload,
  AddRecurringDepositPayload,
  AddRealEstatePayload,
  AddRetirementInvestmentPayload,
  AddTemplatePayload,
  BondInvestment,
  BondTransaction,
  CashFlowTemplate,
  CashFlowTemplateStatus,
  CouponFrequency,
  Debt,
  DebtPayment,
  FixedDepositInvestment,
  ForeignInvestment,
  GoldInvestment,
  GoldItem,
  GoldSale,
  Investment,
  LockInInvestment,
  RetirementInvestment,
  RealEstateInvestment,
  RsuInvestment,
  SecurityInvestment,
  SecurityTransaction,
  PendingRepeat,
  RDDeposit,
  RecurringDepositInvestment,
  SellGoldItemPayload,
  Store,
  AddSecurityPayload,
  AddSecurityTransactionPayload,
  WorthSnapshot,
} from './types'

import { GOLD_RATES_PER_GRAM, LOCK_IN_YEARS, SUPPORTED_CURRENCIES } from './config'

// Re-exported for backwards compatibility; the canonical home is types.ts.
export type { AddActionPayload, AddAccountPayload }

export const STORAGE_KEY = 'money-history.v1'

// The accountIdTo value used when an action has no destination account: money
// paid to an external payee, who is named on the transaction rather than
// tracked as an account. Every "has no destination" site refers to this
// constant instead of a bare empty string.
export const EXTERNAL_TARGET = ''

export const createEmptyStore = (): Store => ({
  accounts: [],
  actions: [],
  templates: [],
  investments: [],
  debts: [],
})

export const newId = (): string =>
  (globalThis.crypto as Crypto | undefined)?.randomUUID?.() ??
  Math.random().toString(36).slice(2) + Date.now().toString(36)

// ---- Date helpers (pure; no auto-applying timers anywhere in the app) ----

// Number of days in a month, using 1-based month (1..12).
export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate()

// Clamp a day-of-month to the valid range of the target month.
export const clampDayOfMonth = (year: number, month: number, dom: number): number =>
  Math.min(Math.max(dom, 1), daysInMonth(year, month))

// Parse an ISO YYYY-MM-DD into { year, month } (1-based month).
export const parseYearMonth = (iso: string): { year: number; month: number } => {
  const [y, m] = iso.split('-').map(Number)
  return { year: y ?? 0, month: m ?? 1 }
}

// 'YYYY-MM' substring of an ISO date.
export const yearMonthOf = (iso: string): string => iso.slice(0, 7)

// ---- Balance computations ----

// Bank (savings) accounts — everything that is not a credit card. Credit
// cards are debts and are listed in the Debts section, so every page that
// shows "accounts" defers to this helper instead of re-filtering.
export const bankAccounts = (accounts: Account[]): Account[] =>
  accounts.filter((a) => a.accountType !== 'credit_card')

// Credit-card accounts, for the Debts section.
export const creditCardAccounts = (accounts: Account[]): Account[] =>
  accounts.filter((a) => a.accountType === 'credit_card')

// True when an action takes money OUT of an account: moving it to another
// account (transfer) or paying an external payee (payment).
const isOutflow = (a: Action): boolean =>
  a.type === 'transfer' || a.type === 'payment'

// Sum of the money that left an account for investments and the money that
// came back from them: fixed-deposit, lock-in scheme and retirement scheme
// principal (funding), recurring-deposit deposits (drawn one at a time),
// bond transactions (buys draw from a bank account, redeems/coupons pay into
// one), security transactions (buys draw from a bank/broker account,
// redeems pay into one) and real-estate purchases (drawn from a bank account
// when one is named).
//
// NOTE: investment transactions affect account balances and net worth, but
// they are deliberately NOT cash-flow Actions — they do not appear in monthly
// spend/income summaries. Portfolio moves are not income or expenses.
const investmentFlow = (
  investments: Investment[],
  accountId: string,
  cutoffIso?: string,
): number => {
  let flow = 0
  for (const inv of investments) {
    if (
      inv.type === 'fixed_deposit' ||
      inv.type === 'ppf' ||
      inv.type === 'ssy' ||
      inv.type === 'epf' ||
      inv.type === 'nps'
    ) {
      if (inv.fundingAccountId !== accountId) continue
      if (cutoffIso && inv.startDate > cutoffIso) continue
      flow += inv.principal
      continue
    }
    if (inv.type === 'rsu' || inv.type === 'foreign_investment') {
      // Foreign holdings have no funding account: their value is entered
      // manually and never moves money through an account.
      continue
    }
    if (inv.type === 'recurring_deposit') {
      // Each recorded deposit draws from the funding account on its own date.
      for (const dep of inv.deposits) {
        if (cutoffIso && dep.date > cutoffIso) continue
        flow += dep.amount
      }
      continue
    }
    if (inv.type === 'real_estate') {
      if (inv.fundingAccountId !== accountId) continue
      if (cutoffIso && inv.purchaseDate > cutoffIso) continue
      flow += inv.purchasePrice
      continue
    }
    if (inv.type === 'bond') {
      for (const t of inv.transactions) {
        if (t.accountIdTo !== accountId) continue
        if (cutoffIso && t.date > cutoffIso) continue
        flow += t.kind === 'buy' ? t.amount : -t.amount
      }
      continue
    }
    if (inv.type === 'gold') {
      // Selling a gold item pays cash into a bank account.
      for (const it of inv.items) {
        if (!it.sold || it.sold.accountId !== accountId) continue
        if (cutoffIso && it.sold.date > cutoffIso) continue
        flow -= it.sold.amount
      }
      continue
    }
    for (const tx of inv.transactions) {
      if (cutoffIso && tx.date > cutoffIso) continue
      const amount = tx.units * tx.unitPrice
      if (tx.kind === 'buy' && tx.accountIdFrom === accountId) flow += amount
      if (tx.kind === 'redeem' && tx.accountIdTo === accountId) flow -= amount
    }
  }
  return flow
}

// Compute the current balance of an account from its opening balance, actions
// and the principal of any investments funded from it. `investments` is a
// REQUIRED input (like WorthSnapshot): omitting it silently overstates any
// account that funds an investment.
export const accountBalance = (
  account: Account,
  actions: Action[],
  investments: Investment[],
): number => {
  let balance = account.openingBalance
  for (const a of actions) {
    if (a.accountIdTo === account.id) balance += a.amount
    if (a.accountIdFrom === account.id && isOutflow(a)) balance -= a.amount
  }
  return balance - investmentFlow(investments, account.id)
}

// Compute the balance of an account considering only actions dated on or
// before the given ISO cutoff date (inclusive), and investments funded on or
// before it. Used for historical snapshots (e.g. "net worth at the end of
// last month").
export const accountBalanceAsOf = (
  account: Account,
  actions: Action[],
  cutoffIso: string,
  investments: Investment[],
): number => {
  let balance = account.openingBalance
  for (const a of actions) {
    if (a.date > cutoffIso) continue
    if (a.accountIdTo === account.id) balance += a.amount
    if (a.accountIdFrom === account.id && isOutflow(a)) balance -= a.amount
  }
  return balance - investmentFlow(investments, account.id, cutoffIso)
}

export const balances = (
  accounts: Account[],
  actions: Action[],
  investments: Investment[],
) =>
  accounts.reduce<Record<string, number>>(
    (acc, a) => {
      acc[a.id] = accountBalance(a, actions, investments)
      return acc
    },
    {} as Record<string, number>,
  )

// ---- Bonds ----

// Face-value units currently held: Σ buy units − Σ redeem units. Coupon
// transactions never change units — they are pure income moved between the
// bond and a bank account.
export const bondUnits = (inv: BondInvestment): number =>
  inv.transactions.reduce((sum, t) => {
    if (t.kind === 'buy') return sum + t.units
    if (t.kind === 'redeem') return sum - t.units
    return sum
  }, 0)

// Face-value units held on or before the cutoff (inclusive).
const bondUnitsAsOf = (inv: BondInvestment, cutoffIso: string): number =>
  inv.transactions.reduce((sum, t) => {
    if (t.date > cutoffIso) return sum
    if (t.kind === 'buy') return sum + t.units
    if (t.kind === 'redeem') return sum - t.units
    return sum
  }, 0)

// The date an investment started counting towards net worth.
export const investmentStartDate = (inv: Investment): string => {
  if (inv.type === 'fixed_deposit') return inv.startDate
  if (inv.type === 'recurring_deposit') return inv.startDate
  if (
    inv.type === 'ppf' ||
    inv.type === 'ssy' ||
    inv.type === 'epf' ||
    inv.type === 'nps'
  ) {
    return inv.startDate
  }
  if (inv.type === 'bond') return inv.issueDate
  if (inv.type === 'real_estate') return inv.purchaseDate
  if (inv.type === 'rsu' || inv.type === 'foreign_investment') {
    // Foreign holdings are undated: their manually entered value always
    // counts, like a security with no transactions yet.
    return ''
  }
  if (inv.type === 'gold') {
    // The holding starts with its earliest known purchase; items with an
    // unknown date do not hold it back, and an all-unknown holding has no
    // start date (it is then always counted, at zero value until items exist).
    const dated = inv.items
      .map((it) => it.purchaseDate)
      .filter((d) => d !== '')
    return dated.length
      ? dated.reduce((first, d) => (d < first ? d : first), dated[0])
      : ''
  }
  // A security has no fixed start date; it begins with its first transaction.
  return inv.transactions.length
    ? inv.transactions.reduce(
        (first, tx) => (tx.date < first ? tx.date : first),
        inv.transactions[0].date,
      )
    : ''
}

// Current value of an investment. For a fixed deposit this is simply the
// principal; interest accrual is not modelled yet. A recurring deposit is
// worth the deposits recorded so far. A bond is held at face value (units ×
// face value per unit); coupons are income, not value. For a
// security it is the units held times the most recently recorded price/NAV.
// A real-estate holding is worth the user-edited current value (which starts
// at the purchase price and never grows on assumptions). A gold holding is
// the sum of its unsold items, each at weight × the rate for its karat. An
// RSU or foreign holding is worth its manually entered value.
export const investmentValue = (investment: Investment): number => {
  if (investment.type === 'fixed_deposit') return investment.principal
  if (investment.type === 'recurring_deposit') return rdDeposited(investment)
  if (
    investment.type === 'ppf' ||
    investment.type === 'ssy' ||
    investment.type === 'epf' ||
    investment.type === 'nps'
  ) {
    return investment.principal
  }
  if (investment.type === 'bond')
    return bondUnits(investment) * investment.faceValuePerUnit
  if (investment.type === 'real_estate') return investment.currentValue
  if (investment.type === 'gold') return goldHoldingValue(investment)
  if (investment.type === 'rsu' || investment.type === 'foreign_investment')
    return investment.currentValue
  const units = securityUnits(investment)
  if (units === 0) return 0
  return units * currentUnitPrice(investment)
}

// Value of an investment on or before the cutoff, using only transactions
// dated on or before it. Undated kinds (real estate's value edit, RSUs and
// foreign holdings) read their current value, like an FD's principal.
export const investmentValueAsOf = (
  investment: Investment,
  cutoffIso: string,
): number => {
  if (investment.type === 'fixed_deposit') return investment.principal
  if (investment.type === 'recurring_deposit') {
    return investment.deposits
      .filter((dep) => dep.date <= cutoffIso)
      .reduce((sum, dep) => sum + dep.amount, 0)
  }
  if (
    investment.type === 'ppf' ||
    investment.type === 'ssy' ||
    investment.type === 'epf' ||
    investment.type === 'nps'
  ) {
    return investment.principal
  }
  if (investment.type === 'bond')
    return bondUnitsAsOf(investment, cutoffIso) * investment.faceValuePerUnit
  // A real-estate value edit is undated, so a historical snapshot reads the
  // current value like an FD's principal; callers already gate inclusion on
  // the purchase date.
  if (investment.type === 'real_estate') return investment.currentValue
  if (investment.type === 'rsu' || investment.type === 'foreign_investment')
    return investment.currentValue
  if (investment.type === 'gold') {
    // Items sold after the cutoff still counted then, at their weight × rate;
    // goldItemValue cannot be reused because it reads the (later) sale record.
    return investment.items
      .filter(
        (it) =>
          it.purchaseDate <= cutoffIso &&
          !(it.sold && it.sold.date <= cutoffIso),
      )
      .reduce(
        (sum, it) => sum + it.weightGrams * GOLD_RATES_PER_GRAM[it.karat],
        0,
      )
  }
  const asOf: SecurityInvestment = {
    ...investment,
    transactions: investment.transactions.filter((tx) => tx.date <= cutoffIso),
  }
  const units = securityUnits(asOf)
  if (units === 0) return 0
  return units * currentUnitPrice(asOf)
}

// Total units held by a security (buys minus redeems).
export const securityUnits = (inv: SecurityInvestment): number =>
  inv.transactions.reduce(
    (sum, tx) => sum + (tx.kind === 'buy' ? tx.units : -tx.units),
    0,
  )

// The most recently recorded price/NAV of a security, by transaction date
// (latest insertion wins a same-day tie). 0 when there are no transactions.
export const currentUnitPrice = (inv: SecurityInvestment): number => {
  let price = 0
  let latest = ''
  for (const tx of inv.transactions) {
    if (tx.date >= latest) {
      latest = tx.date
      price = tx.unitPrice
    }
  }
  return price
}

export const netWorth = ({ accounts, actions, investments, debts }: WorthSnapshot): number =>
  accounts.reduce((sum, a) => sum + accountBalance(a, actions, investments), 0) +
  investments.reduce((sum, inv) => sum + investmentValue(inv), 0) -
  debts.reduce((sum, d) => sum + debtBalance(d), 0)

// Net worth considering only actions dated on or before the cutoff (inclusive).
// Investments and debts count only if they existed by the cutoff, at their
// value/balance then.
export const netWorthAsOf = (
  { accounts, actions, investments, debts }: WorthSnapshot,
  cutoffIso: string,
): number =>
  accounts.reduce(
    (sum, a) => sum + accountBalanceAsOf(a, actions, cutoffIso, investments),
    0,
  ) +
  investments
    .filter(
      (inv) =>
        // Gold inclusion is decided per-item (the per-item cutoff filter in
        // investmentValueAsOf), so an undated item grouped with dated ones
        // is not dropped by the holding-level start date at earlier cutoffs.
        inv.type === 'gold' || investmentStartDate(inv) <= cutoffIso,
    )
    .reduce((sum, inv) => sum + investmentValueAsOf(inv, cutoffIso), 0) -
  debts
    .filter((d) => d.startDate <= cutoffIso)
    .reduce((sum, d) => sum + debtBalanceAsOf(d, cutoffIso), 0)

// ---- Validation helpers (pure, used by both UI and tests). ----

export const addAccount = (_store: Store, payload: AddAccountPayload): Account => ({
  id: newId(),
  name: payload.name.trim(),
  bank: payload.bank.trim(),
  accountType: payload.accountType ?? 'savings',
  currency: payload.currency,
  openingBalance: payload.openingBalance,
})

export const addAction = (_store: Store, payload: AddActionPayload): Action => ({
  id: newId(),
  type: payload.type,
  date: payload.date,
  amount: payload.amount,
  currency: payload.currency,
  accountIdFrom: payload.accountIdFrom,
  accountIdTo: payload.accountIdTo,
  sourceLabel: payload.sourceLabel,
  payee: (payload.payee ?? '').trim(),
  notes: payload.notes,
  status: payload.status ?? 'manual',
})

export const removeAction = (store: Store, id: string): Action[] =>
  store.actions.filter((a) => a.id !== id)

// Replace an existing action's editable fields (validated by the caller).
export const updateAction = (
  store: Store,
  id: string,
  payload: AddActionPayload,
): Action[] =>
  store.actions.map((a) =>
    a.id === id
      ? {
          ...a,
          type: payload.type,
          date: payload.date,
          amount: payload.amount,
          currency: payload.currency,
          accountIdFrom: payload.accountIdFrom,
          accountIdTo: payload.accountIdTo,
          sourceLabel: payload.sourceLabel,
          payee: (payload.payee ?? '').trim(),
          notes: payload.notes,
        }
      : a,
  )

// When a repeated action's date changes, keep the originating template's
// lastRepeatDate marker consistent so the paid-month bookkeeping follows the
// action. Only repeated actions (which carry a templateId) are affected; edits
// within the same month or unrelated records leave the marker untouched.
export const syncTemplateRepeatMarker = (
  store: Store,
  updated: Action,
): CashFlowTemplate[] => {
  const templateId = updated.templateId
  if (!templateId) return store.templates
  const original = store.actions.find((a) => a.id === updated.id)
  if (!original || original.templateId !== templateId) return store.templates
  if (yearMonthOf(original.date) === yearMonthOf(updated.date)) {
    return store.templates
  }
  return store.templates.map((t) =>
    t.id === templateId ? { ...t, lastRepeatDate: updated.date } : t,
  )
}

// Undo support: re-insert the previously deleted item.
export const restoreAction = (store: Store, action: Action): Action[] =>
  [...store.actions, action]

// Re-insert a deleted account at its original position. `index` is the slot it
// occupied before deletion; if that slot is now out of range (because other
// accounts were reordered or removed), fall back to the end. Preserves
// unrelated account orderings made after the deletion.
export const restoreAccount = (
  store: Store,
  account: Account,
  index?: number,
): Account[] => {
  const next = [...store.accounts]
  const at =
    index !== undefined && index >= 0 && index <= next.length
      ? index
      : next.length
  next.splice(at, 0, account)
  return next
}

export const restoreTemplate = (
  store: Store,
  template: CashFlowTemplate,
): CashFlowTemplate[] => [...store.templates, template]

// Undo a dismissed pending repeat: drop its month from dismissedMonths so it
// is regenerated on the next render.
export const restorePendingRepeat = (
  store: Store,
  repeat: PendingRepeat,
): CashFlowTemplate[] =>
  store.templates.map((t) => {
    if (t.id !== repeat.templateId) return t
    const yearMonth = yearMonthOf(repeat.date)
    return {
      ...t,
      dismissedMonths: (t.dismissedMonths ?? []).filter((m) => m !== yearMonth),
    }
  })

// Reorder accounts for display priority (swap with the neighbour).
export const moveAccount = (
  store: Store,
  id: string,
  direction: 'up' | 'down',
): Account[] => {
  const idx = store.accounts.findIndex((a) => a.id === id)
  if (idx < 0) return store.accounts
  const target = direction === 'up' ? idx - 1 : idx + 1
  if (target < 0 || target >= store.accounts.length) return store.accounts
  const next = [...store.accounts]
  ;[next[idx], next[target]] = [next[target], next[idx]]
  return next
}

export const removeAccount = (store: Store, id: string): Account[] =>
  store.accounts.filter((a) => a.id !== id)

// ---- Investments (pure helpers; the UI owns mutation timing) ----

// Creates a fixed deposit. Bonds are created with addBond instead.
export const addInvestment = (
  _store: Store,
  payload: AddInvestmentPayload,
): FixedDepositInvestment => ({
  id: newId(),
  type: payload.type,
  name: payload.name.trim(),
  currency: payload.currency,
  principal: payload.principal,
  fundingAccountId: payload.fundingAccountId,
  brokerAccountId: payload.brokerAccountId,
  startDate: payload.startDate,
  maturityDate: payload.maturityDate,
  interestRatePct: payload.interestRatePct,
  interestPayout: payload.interestPayout,
  maturityHandling: payload.maturityHandling,
})

export const removeInvestment = (store: Store, id: string): Investment[] =>
  store.investments.filter((inv) => inv.id !== id)

// ---- Recurring deposit ----

// True when an investment is a recurring deposit (narrows the union).
const isRecurringDeposit = (inv: Investment): inv is RecurringDepositInvestment =>
  inv.type === 'recurring_deposit'

// Total of the deposits recorded so far.
export const rdDeposited = (inv: RecurringDepositInvestment): number =>
  inv.deposits.reduce((sum, dep) => sum + dep.amount, 0)

// Creates a recurring-deposit investment. The maturity date is derived from
// the start date plus the term in months; deposits are recorded one at a
// time afterwards with recordRDDeposit.
export const addRecurringDeposit = (
  _store: Store,
  payload: AddRecurringDepositPayload,
): RecurringDepositInvestment => ({
  id: newId(),
  type: 'recurring_deposit',
  name: payload.name.trim(),
  currency: payload.currency,
  monthlyAmount: payload.monthlyAmount,
  termMonths: payload.termMonths,
  fundingAccountId: payload.fundingAccountId,
  brokerAccountId: payload.brokerAccountId,
  startDate: payload.startDate,
  maturityDate: addMonths(payload.startDate, payload.termMonths),
  interestRatePct: payload.interestRatePct,
  interestPayout: payload.interestPayout,
  maturityHandling: payload.maturityHandling,
  deposits: [],
})

export const validateAddRecurringDeposit = (
  store: Store,
  payload: AddRecurringDepositPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Name is required.')
  }
  if (
    !Number.isFinite(payload.monthlyAmount) ||
    payload.monthlyAmount <= 0
  ) {
    throw new ValidationError('Monthly amount must be greater than zero.')
  }
  if (!Number.isInteger(payload.termMonths) || payload.termMonths <= 0) {
    throw new ValidationError('Term must be a whole number of months.')
  }
  const from = store.accounts.find((a) => a.id === payload.fundingAccountId)
  if (!from) {
    throw new ValidationError('Funding account does not exist.')
  }
  if (from.accountType !== 'savings') {
    throw new ValidationError(
      'Investments must be funded from a bank account.',
    )
  }
  if (payload.brokerAccountId) {
    const broker = store.accounts.find((a) => a.id === payload.brokerAccountId)
    if (!broker) {
      throw new ValidationError('Broker account does not exist.')
    }
  }
  if (!payload.startDate || !isValidISODate(payload.startDate)) {
    throw new ValidationError(
      'Start date must be a valid date (YYYY-MM-DD).',
    )
  }
  if (
    payload.interestRatePct !== null &&
    (!Number.isFinite(payload.interestRatePct) || payload.interestRatePct < 0)
  ) {
    throw new ValidationError('Interest rate must be zero or greater.')
  }
}

// Records one monthly deposit against a recurring deposit. The money is
// always drawn from the deposit's funding account, so there is nothing to
// choose — just the date and the amount paid. Callers must validate with
// validateRDDeposit first (the store action and the form both do).
export const recordRDDeposit = (
  _store: Store,
  _investmentId: string,
  payload: AddRDDepositPayload,
): RDDeposit => ({
  id: newId(),
  date: payload.date,
  amount: payload.amount,
})

export const validateRDDeposit = (
  store: Store,
  investmentId: string,
  payload: AddRDDepositPayload,
): void => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || !isRecurringDeposit(inv)) {
    throw new ValidationError('Investment does not exist.')
  }
  if (!payload.date || !isValidISODate(payload.date)) {
    throw new ValidationError(
      'Deposit date must be a valid date (YYYY-MM-DD).',
    )
  }
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new ValidationError('Deposit amount must be greater than zero.')
  }
  // The term window is enforced so deposits.length can never exceed
  // termMonths and a dated snapshot is never distorted by a deposit the RD
  // could not have received.
  if (payload.date < inv.startDate) {
    throw new ValidationError(
      'Deposit date cannot be before the start date.',
    )
  }
  if (payload.date > inv.maturityDate) {
    throw new ValidationError(
      'Deposit date cannot be after the maturity date.',
    )
  }
  if (inv.deposits.length >= inv.termMonths) {
    throw new ValidationError(
      `All ${inv.termMonths} deposits are already recorded. Delete one to record a different one.`,
    )
  }
}

export const removeRDDeposit = (
  store: Store,
  investmentId: string,
  depositId: string,
): Investment[] =>
  store.investments.map((inv) =>
    isRecurringDeposit(inv) && inv.id === investmentId
      ? { ...inv, deposits: inv.deposits.filter((d) => d.id !== depositId) }
      : inv,
  )

export const restoreRDDeposit = (
  store: Store,
  investmentId: string,
  deposit: RDDeposit,
  index: number,
): Investment[] =>
  store.investments.map((inv) =>
    isRecurringDeposit(inv) && inv.id === investmentId
      ? {
          ...inv,
          deposits: [
            ...inv.deposits.slice(0, index),
            deposit,
            ...inv.deposits.slice(index),
          ],
        }
      : inv,
  )

// ---- PPF / SSY (government lock-in schemes) ----

// A date N months later. The day of month clamps to the last valid day of
// the target month (Jan 31 + 1 month = Feb 28/29). Only ever called with a
// date that passed isValidISODate.
const addMonths = (iso: string, months: number): string => {
  const [y, m, d] = iso.split('-').map(Number)
  const total = y * 12 + (m - 1) + months
  const year = Math.floor(total / 12)
  const month = (total % 12) + 1
  const day = Math.min(d, daysInMonth(year, month))
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// A date N years later, e.g. the maturity of a lock-in scheme. Feb 29
// clamps to Feb 28 in a non-leap target year (same clamping as addMonths).
const addYears = (iso: string, years: number): string =>
  addMonths(iso, years * 12)

// True for a well-formed ISO date: 'YYYY-MM-DD' with a real calendar day
// (e.g. '2024-02-30' is rejected, '2024-02-29' in a leap year is not).
const isValidISODate = (iso: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const [y, m, d] = iso.split('-').map(Number)
  if (m < 1 || m > 12 || d < 1) return false
  return d <= new Date(y, m, 0).getDate()
}

// Creates a PPF or SSY investment. The maturity date is derived from the
// scheme's lock-in (15 / 21 years), so it is never entered by hand.
export const addLockInInvestment = (
  _store: Store,
  payload: AddLockInInvestmentPayload,
): LockInInvestment => ({
  id: newId(),
  type: payload.type,
  name: payload.name.trim(),
  currency: payload.currency,
  principal: payload.principal,
  fundingAccountId: payload.fundingAccountId,
  startDate: payload.startDate,
  maturityDate: addYears(payload.startDate, LOCK_IN_YEARS[payload.type]),
  interestRatePct: payload.interestRatePct,
})

// The checks every bank-funded scheme shares (lock-in and retirement alike):
// a name, a positive principal, a savings funding account, a valid start date
// and an optional non-negative interest rate.
const validateFundedScheme = (
  store: Store,
  payload: {
    name: string
    principal: number
    fundingAccountId: string
    startDate: string
    interestRatePct: number | null
  },
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Name is required.')
  }
  if (!Number.isFinite(payload.principal) || payload.principal <= 0) {
    throw new ValidationError('Principal must be greater than zero.')
  }
  const from = store.accounts.find((a) => a.id === payload.fundingAccountId)
  if (!from) {
    throw new ValidationError('Funding account does not exist.')
  }
  if (from.accountType !== 'savings') {
    throw new ValidationError(
      'Investments must be funded from a bank account.',
    )
  }
  if (!payload.startDate) {
    throw new ValidationError('Start date is required.')
  }
  if (!isValidISODate(payload.startDate)) {
    throw new ValidationError(
      'Start date must be a valid date (YYYY-MM-DD).',
    )
  }
  if (
    payload.interestRatePct !== null &&
    (!Number.isFinite(payload.interestRatePct) || payload.interestRatePct < 0)
  ) {
    throw new ValidationError('Interest rate must be zero or greater.')
  }
}

export const validateAddLockInInvestment = (
  store: Store,
  payload: AddLockInInvestmentPayload,
): void => {
  validateFundedScheme(store, payload)
}

// ---- EPF / NPS (retirement schemes) ----

// Creates an EPF or NPS investment: like a lock-in scheme — funded from a
// bank account, valued at the total deposited — but with no derived maturity
// date (EPF has no fixed statutory term; NPS locks in until age 60).
export const addRetirementInvestment = (
  _store: Store,
  payload: AddRetirementInvestmentPayload,
): RetirementInvestment => ({
  id: newId(),
  type: payload.type,
  name: payload.name.trim(),
  currency: payload.currency,
  principal: payload.principal,
  fundingAccountId: payload.fundingAccountId,
  startDate: payload.startDate,
  interestRatePct: payload.interestRatePct,
})

export const validateAddRetirementInvestment = (
  store: Store,
  payload: AddRetirementInvestmentPayload,
): void => {
  validateFundedScheme(store, payload)
}

// ---- Real estate ----

// Creates a real-estate holding. Its value starts at the purchase price and
// only ever changes through an explicit edit (updateRealEstateValue).
export const addRealEstate = (
  _store: Store,
  payload: AddRealEstatePayload,
): RealEstateInvestment => ({
  id: newId(),
  type: 'real_estate',
  name: payload.name.trim(),
  currency: payload.currency,
  yieldsIncome: payload.yieldsIncome,
  location: payload.location.trim(),
  purchasePrice: payload.purchasePrice,
  purchaseDate: payload.purchaseDate,
  currentValue: payload.purchasePrice,
  fundingAccountId: payload.fundingAccountId || null,
  notes: payload.notes,
})

export const validateAddRealEstate = (
  store: Store,
  payload: AddRealEstatePayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Property name is required.')
  }
  if (
    !Number.isFinite(payload.purchasePrice) ||
    payload.purchasePrice <= 0
  ) {
    throw new ValidationError(
      'Purchase price must be greater than zero.',
    )
  }
  if (!payload.purchaseDate) {
    throw new ValidationError('Purchase date is required.')
  }
  // The funding account is optional (a property owned before tracking
  // started has no transaction), but when one is named it must be a bank
  // account like every other investment.
  if (payload.fundingAccountId) {
    const from = store.accounts.find(
      (a) => a.id === payload.fundingAccountId,
    )
    if (!from) {
      throw new ValidationError('Funding account does not exist.')
    }
    if (from.accountType !== 'savings') {
      throw new ValidationError(
        'Real-estate purchases must be funded from a bank account.',
      )
    }
  }
}

// Edit the current value of a real-estate holding. The purchase price is
// never changed — only the (undated) current value moves.
export const updateRealEstateValue = (
  store: Store,
  id: string,
  currentValue: number,
): Investment[] => {
  if (
    !Number.isFinite(currentValue) ||
    currentValue < 0
  ) {
    throw new ValidationError(
      'Current value must be zero or greater.',
    )
  }
  // Refuse ids that match no real-estate holding instead of silently
  // no-op'ing, so callers cannot report a success that changed nothing.
  const target = store.investments.find(
    (inv) => inv.id === id && inv.type === 'real_estate',
  )
  if (!target) {
    throw new ValidationError('Real-estate holding does not exist.')
  }
  return store.investments.map((inv) =>
    inv.id === id && inv.type === 'real_estate'
      ? { ...inv, currentValue }
      : inv,
  )
}

// ---- RSUs and foreign investments ----

// Creates an RSU or foreign-investment holding. Its value is the manually
// entered amount in the holding's own currency and only ever changes through
// an explicit edit (updateForeignHoldingValue). No money moves: there is no
// funding account and no transaction history.
export const addForeignHolding = (
  _store: Store,
  payload: AddForeignHoldingPayload,
): RsuInvestment | ForeignInvestment => ({
  id: newId(),
  type: payload.type,
  name: payload.name.trim(),
  currency: payload.currency,
  currentValue: payload.currentValue,
})

export const validateAddForeignHolding = (
  _store: Store,
  payload: AddForeignHoldingPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Name is required.')
  }
  if (!SUPPORTED_CURRENCIES.includes(payload.currency)) {
    throw new ValidationError(
      `Currency must be one of ${SUPPORTED_CURRENCIES.join(', ')}.`,
    )
  }
  if (
    !Number.isFinite(payload.currentValue) ||
    payload.currentValue <= 0
  ) {
    throw new ValidationError(
      'Value must be greater than zero.',
    )
  }
}

// Edit the value of an RSU or foreign-investment holding. Like the
// real-estate edit, only the (undated) current value moves; the stored
// currency never changes.
export const updateForeignHoldingValue = (
  store: Store,
  id: string,
  currentValue: number,
): Investment[] => {
  if (!Number.isFinite(currentValue) || currentValue < 0) {
    throw new ValidationError(
      'Current value must be zero or greater.',
    )
  }
  // Refuse ids that match no foreign holding instead of silently no-op'ing,
  // so callers cannot report a success that changed nothing.
  const target = store.investments.find(
    (inv) => inv.id === id && isForeignHolding(inv),
  )
  if (!target) {
    throw new ValidationError('Foreign holding does not exist.')
  }
  return store.investments.map((inv) =>
    inv.id === id && isForeignHolding(inv)
      ? { ...inv, currentValue }
      : inv,
  )
}

// True for RSU and foreign-investment holdings (narrows the union).
export const isForeignHolding = (
  inv: Investment,
): inv is RsuInvestment | ForeignInvestment =>
  inv.type === 'rsu' || inv.type === 'foreign_investment'

// ---- Stocks & mutual funds (securities) ----

// A security is created with just a name; its units and cash flows are added
// one transaction at a time.
export const addSecurity = (
  _store: Store,
  payload: AddSecurityPayload,
): Investment => ({
  id: newId(),
  type: payload.type,
  name: payload.name.trim(),
  currency: payload.currency,
  transactions: [],
})

export const validateAddSecurity = (
  _store: Store,
  payload: AddSecurityPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Name is required.')
  }
}

// True for stock and mutual-fund holdings (the securities with per-
// transaction prices/NAV), excluding FDs and bonds.
const isSecurity = (inv: Investment): inv is SecurityInvestment =>
  inv.type === 'stock' || inv.type === 'mutual_fund'

// Record a buy or redeem against a security. Buys may carry no account at all
// (an existing holding entered without any money transaction); redeems must
// name the account the money lands in.
export const recordSecurityTransaction = (
  store: Store,
  investmentId: string,
  payload: AddSecurityTransactionPayload,
): SecurityTransaction => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || !isSecurity(inv)) {
    throw new ValidationError('Investment does not exist.')
  }
  validateSecurityTransaction(store, inv, payload)
  return {
    id: newId(),
    date: payload.date,
    kind: payload.kind,
    units: payload.units,
    unitPrice: payload.unitPrice,
    accountIdFrom: payload.kind === 'buy' ? payload.accountIdFrom : null,
    accountIdTo: payload.kind === 'redeem' ? payload.accountIdTo : EXTERNAL_TARGET,
  }
}

export const validateSecurityTransaction = (
  store: Store,
  inv: SecurityInvestment,
  payload: AddSecurityTransactionPayload,
): void => {
  if (!payload.date) {
    throw new ValidationError('Date is required.')
  }
  if (
    !Number.isFinite(payload.units) ||
    payload.units <= 0 ||
    !Number.isFinite(payload.unitPrice) ||
    payload.unitPrice <= 0
  ) {
    throw new ValidationError('Units and price must be greater than zero.')
  }
  // Only cash accounts can move money for a security transaction.
  const isCashAccount = (id: string): boolean => {
    const acct = store.accounts.find((a) => a.id === id)
    return !!acct && (acct.accountType === 'savings' || acct.accountType === 'broker')
  }
  if (payload.kind === 'buy') {
    if (
      payload.accountIdFrom !== null &&
      !isCashAccount(payload.accountIdFrom)
    ) {
      throw new ValidationError(
        'A buy must draw from a bank or broker account, or have no transaction.',
      )
    }
    return
  }
  if (!isCashAccount(payload.accountIdTo)) {
    throw new ValidationError(
      'A redeem must pay into a bank or broker account.',
    )
  }
  const held = securityUnits(inv)
  // Compare with a small epsilon so a redeem of units that were bought as a
  // sum of fractional buys (e.g. 0.1 + 0.2 = 0.30000000000000004) is not
  // rejected by floating-point noise.
  if (payload.units > held + 1e-9) {
    throw new ValidationError(
      `Cannot redeem more than the ${held} units held.`,
    )
  }
  // The final total is not enough for backdated entries: a redeem dated
  // before the buy it draws on would pass here yet leave the holding with
  // negative units before that date. Verify the running balance of the
  // resulting dated history stays nonnegative.
  validateSecurityHistory(
    [
      ...inv.transactions,
      {
        id: '',
        date: payload.date,
        kind: payload.kind,
        units: payload.units,
        unitPrice: payload.unitPrice,
        accountIdFrom: null,
        accountIdTo: '',
      },
    ],
    'This redemption is dated before enough units were bought.',
  )
}

// The running unit balance of a dated history must never dip below zero
// (with an epsilon for floating-point noise). Buys add, redeems subtract;
// the history is read in chronological order with recording order kept for
// same-day ties.
export const validateSecurityHistory = (
  transactions: SecurityTransaction[],
  message = 'This redemption exceeds the units held on its date.',
): void => {
  const dated = [...transactions].sort((a, b) => a.date.localeCompare(b.date))
  let running = 0
  for (const tx of dated) {
    running += tx.kind === 'buy' ? tx.units : -tx.units
    if (running < -1e-9) {
      throw new ValidationError(message)
    }
  }
}

// Deleting a transaction can leave retained redemptions unfunded (e.g. the
// buy those units were drawn from). Returns the error message when the
// deletion would break the holding, or null when it is safe.
export const removeSecurityTransactionError = (
  store: Store,
  investmentId: string,
  transactionId: string,
): string | null => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || !isSecurity(inv)) {
    return 'Investment does not exist.'
  }
  const remaining = inv.transactions.filter((tx) => tx.id !== transactionId)
  try {
    validateSecurityHistory(
      remaining,
      'This transaction cannot be deleted: the remaining redemptions depend on its units.',
    )
    return null
  } catch (e) {
    return e instanceof Error ? e.message : 'Cannot delete the transaction.'
  }
}

// Append a transaction to a security holding (used when recording a new
// transaction and when undoing a deleted one).
export const appendSecurityTransaction = (
  store: Store,
  investmentId: string,
  transaction: SecurityTransaction,
): Investment[] =>
  store.investments.map((inv) =>
    inv.id === investmentId && isSecurity(inv)
      ? { ...inv, transactions: [...inv.transactions, transaction] }
      : inv,
  )

// Drop one transaction from a security; returns the remaining investments.
export const removeSecurityTransaction = (
  store: Store,
  investmentId: string,
  transactionId: string,
): Investment[] =>
  store.investments.map((inv) =>
    inv.id === investmentId && isSecurity(inv)
      ? {
          ...inv,
          transactions: inv.transactions.filter((tx) => tx.id !== transactionId),
        }
      : inv,
  )

// Undo support: re-insert a deleted transaction into its security at its
// original position, so same-day valuation order is preserved. Throws when
// the restored history would be invalid (e.g. a redeem restored after a
// later redeem already cleared the units).
export const restoreSecurityTransaction = (
  store: Store,
  investmentId: string,
  transaction: SecurityTransaction,
  index: number,
): Investment[] => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || !isSecurity(inv)) {
    throw new ValidationError('Investment does not exist.')
  }
  const transactions = [...inv.transactions]
  transactions.splice(
    index >= 0 && index <= transactions.length ? index : transactions.length,
    0,
    transaction,
  )
  validateSecurityHistory(transactions)
  return store.investments.map((i) =>
    i.id === investmentId && isSecurity(i) ? { ...i, transactions } : i,
  )
}

// Undo support: re-insert a previously deleted investment.
export const restoreInvestment = (
  store: Store,
  investment: Investment,
): Investment[] => [...store.investments, investment]

// ---- Physical gold ----

// Value of one item: weight × the current rate for its karat. A sold item
// is worth nothing — its cash moved into a bank account instead.
export const goldItemValue = (item: GoldItem): number =>
  item.sold ? 0 : item.weightGrams * GOLD_RATES_PER_GRAM[item.karat]

// Total value of the unsold items in a gold holding.
export const goldHoldingValue = (inv: GoldInvestment): number =>
  inv.items.reduce((sum, it) => sum + goldItemValue(it), 0)

export const validateAddGold = (
  _store: Store,
  payload: AddGoldPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Gold name is required.')
  }
}

// Creates an empty gold holding; items are added one at a time with
// addGoldItem.
export const addGold = (
  _store: Store,
  payload: AddGoldPayload,
): GoldInvestment => ({
  id: newId(),
  type: 'gold',
  name: payload.name.trim(),
  currency: payload.currency,
  items: [],
})

const goldFor = (store: Store, investmentId: string): GoldInvestment => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || inv.type !== 'gold') {
    throw new ValidationError('Gold holding does not exist.')
  }
  return inv
}

export const validateAddGoldItem = (
  _store: Store,
  payload: AddGoldItemPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Item name is required.')
  }
  if (!Number.isFinite(payload.weightGrams) || payload.weightGrams <= 0) {
    throw new ValidationError('Weight must be greater than zero.')
  }
  if (!(payload.karat in GOLD_RATES_PER_GRAM)) {
    throw new ValidationError('Karat must be 24, 22, 18 or 14.')
  }
  if (
    payload.purchasePrice !== null &&
    (!Number.isFinite(payload.purchasePrice) || payload.purchasePrice < 0)
  ) {
    throw new ValidationError(
      'Purchase price must be zero or greater, or left empty.',
    )
  }
}

export const addGoldItem = (
  store: Store,
  investmentId: string,
  payload: AddGoldItemPayload,
): GoldItem => {
  goldFor(store, investmentId)
  validateAddGoldItem(store, payload)
  return {
    id: newId(),
    name: payload.name.trim(),
    form: payload.form,
    karat: payload.karat,
    weightGrams: payload.weightGrams,
    purchaseDate: payload.purchaseDate,
    purchasePrice: payload.purchasePrice,
    notes: payload.notes,
    sold: null,
  }
}

// Replace an item's editable fields. Identity (id) and the sale record are
// preserved — editing never unsells or resells an item.
export const updateGoldItem = (
  store: Store,
  investmentId: string,
  itemId: string,
  payload: AddGoldItemPayload,
): GoldItem => {
  const inv = goldFor(store, investmentId)
  const item = inv.items.find((it) => it.id === itemId)
  if (!item) {
    throw new ValidationError('Gold item does not exist.')
  }
  validateAddGoldItem(store, payload)
  // Editing a sold item must not backdate its purchase past the sale date;
  // other edits to sold items stay available.
  if (
    item.sold &&
    payload.purchaseDate !== '' &&
    payload.purchaseDate > item.sold.date
  ) {
    throw new ValidationError(
      'The purchase date cannot be after the sale date.',
    )
  }
  return {
    ...item,
    name: payload.name.trim(),
    form: payload.form,
    karat: payload.karat,
    weightGrams: payload.weightGrams,
    purchaseDate: payload.purchaseDate,
    purchasePrice: payload.purchasePrice,
    notes: payload.notes,
  }
}

// Record the sale of an item: the item stops counting towards value and its
// proceeds pay into a bank account. Pure; the UI owns mutation timing.
export const sellGoldItem = (
  store: Store,
  investmentId: string,
  itemId: string,
  payload: SellGoldItemPayload,
): GoldSale => {
  const inv = goldFor(store, investmentId)
  const item = inv.items.find((it) => it.id === itemId)
  if (!item) {
    throw new ValidationError('Gold item does not exist.')
  }
  if (item.sold) {
    throw new ValidationError('This item was already sold.')
  }
  if (!payload.date) {
    throw new ValidationError('Sale date is required.')
  }
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new ValidationError('Amount received must be greater than zero.')
  }
  const acct = store.accounts.find((a) => a.id === payload.accountId)
  if (!acct) {
    throw new ValidationError('Account does not exist.')
  }
  if (acct.accountType !== 'savings') {
    throw new ValidationError(
      'Sale proceeds must be paid into a bank account.',
    )
  }
  if (acct.currency !== inv.currency) {
    throw new ValidationError(
      'The account currency must match the gold holding currency.',
    )
  }
  if (item.purchaseDate !== '' && payload.date < item.purchaseDate) {
    throw new ValidationError(
      'Sale date cannot be before the purchase date.',
    )
  }
  return { date: payload.date, accountId: payload.accountId, amount: payload.amount }
}

// Drop one item from a gold holding. Undo re-inserts it with
// restoreGoldItem.
export const removeGoldItem = (
  store: Store,
  investmentId: string,
  itemId: string,
): Investment[] =>
  store.investments.map((inv) =>
    inv.id === investmentId && inv.type === 'gold'
      ? { ...inv, items: inv.items.filter((it) => it.id !== itemId) }
      : inv,
  )

// Undo support: re-insert a deleted gold item at its original slot (falls
// back to the end when the slot is out of range).
export const restoreGoldItem = (
  store: Store,
  investmentId: string,
  item: GoldItem,
  index?: number,
): Investment[] =>
  store.investments.map((inv) => {
    if (inv.id !== investmentId || inv.type !== 'gold') return inv
    const items = [...inv.items]
    const at =
      index !== undefined && index >= 0 && index <= items.length
        ? index
        : items.length
    items.splice(at, 0, item)
    return { ...inv, items }
  })

// ---- Bonds ----

// Creates a bond holding and records its initial buy in one call (same UX
// pattern as funding an FD). The initial buy is dated on the issue date; its
// amount is units × unit price, drawn from the funding account when one is
// given.
export const addBond = (_store: Store, payload: AddBondPayload): BondInvestment => ({
  id: newId(),
  type: 'bond',
  name: payload.name.trim(),
  currency: payload.currency,
  faceValuePerUnit: payload.faceValuePerUnit,
  couponRatePct: payload.couponRatePct,
  couponFrequency: payload.couponFrequency,
  issueDate: payload.issueDate,
  maturityDate: payload.maturityDate,
  issuer: payload.issuer.trim(),
  transactions: [
    {
      id: newId(),
      date: payload.issueDate,
      kind: 'buy',
      units: payload.initialUnits,
      unitPrice: payload.initialUnitPrice,
      accountIdTo: payload.fundingAccountId,
      amount: payload.initialUnits * payload.initialUnitPrice,
    },
  ],
})

export const validateAddBond = (
  store: Store,
  payload: AddBondPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Bond name is required.')
  }
  if (
    !Number.isFinite(payload.faceValuePerUnit) ||
    payload.faceValuePerUnit <= 0
  ) {
    throw new ValidationError(
      'Face value per unit must be greater than zero.',
    )
  }
  if (
    !Number.isFinite(payload.couponRatePct) ||
    payload.couponRatePct < 0
  ) {
    throw new ValidationError('Coupon rate must be zero or greater.')
  }
  if (!payload.issueDate || !payload.maturityDate) {
    throw new ValidationError('Issue date and maturity date are required.')
  }
  if (payload.maturityDate < payload.issueDate) {
    throw new ValidationError(
      'Maturity date must not be before the issue date.',
    )
  }
  // Like FDs, bonds are always funded from a tracked bank account, so a buy
  // never happens off-books (which would inflate net worth with no account
  // showing the money leave).
  if (!payload.fundingAccountId) {
    throw new ValidationError(
      'Choose the bank account the bond is funded from.',
    )
  }
  const from = store.accounts.find(
    (a) => a.id === payload.fundingAccountId,
  )
  if (!from) {
    throw new ValidationError('Funding account does not exist.')
  }
  if (from.accountType !== 'savings') {
    throw new ValidationError('Bonds must be funded from a bank account.')
  }
  if (!Number.isFinite(payload.initialUnits) || payload.initialUnits <= 0) {
    throw new ValidationError('Initial units must be greater than zero.')
  }
  if (
    !Number.isFinite(payload.initialUnitPrice) ||
    payload.initialUnitPrice < 0
  ) {
    throw new ValidationError('Buy price must be zero or greater.')
  }
}

// Validate a bond transaction against the holding and return the bond.
// Redeem units are checked against the units held at the current end of the
// transaction list — same caveat as any insertion-ordered ledger: a
// back-dated redemption may not match the balance the user saw on that day.
const bondFor = (store: Store, investmentId: string): BondInvestment => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || inv.type !== 'bond') {
    throw new ValidationError('Bond does not exist.')
  }
  return inv
}

export const validateBondTransaction = (
  store: Store,
  investmentId: string,
  payload: AddBondTransactionPayload,
): BondInvestment => {
  const inv = bondFor(store, investmentId)
  if (!payload.date) {
    throw new ValidationError('Date is required.')
  }
  // No kind of transaction can predate the bond itself; a buy can never
  // postdate maturity either (redeems legitimately may).
  if (payload.date < inv.issueDate) {
    throw new ValidationError(
      'Transaction date cannot be before the issue date.',
    )
  }
  const requireBankAccount = (id: string): void => {
    const acct = store.accounts.find((a) => a.id === id)
    if (!acct) {
      throw new ValidationError('Account does not exist.')
    }
    if (acct.accountType !== 'savings') {
      throw new ValidationError(
        'Bond transactions must use a bank account.',
      )
    }
  }
  if (payload.kind === 'buy') {
    if (payload.date > inv.maturityDate) {
      throw new ValidationError(
        'A buy cannot be dated after the maturity date.',
      )
    }
    if (!Number.isFinite(payload.units) || payload.units <= 0) {
      throw new ValidationError('Units must be greater than zero.')
    }
    if (
      !Number.isFinite(payload.unitPrice) ||
      payload.unitPrice < 0
    ) {
      throw new ValidationError('Buy price must be zero or greater.')
    }
    if (!payload.accountIdTo) {
      throw new ValidationError(
        'Choose the bank account the bond is bought from.',
      )
    }
    requireBankAccount(payload.accountIdTo)
    return inv
  }
  if (payload.kind === 'redeem') {
    if (!Number.isFinite(payload.units) || payload.units <= 0) {
      throw new ValidationError('Units must be greater than zero.')
    }
    if (payload.units > bondUnits(inv)) {
      throw new ValidationError(
        'Cannot redeem more units than are held.',
      )
    }
    if (!payload.accountIdTo) {
      throw new ValidationError(
        'Choose the bank account the money is paid to.',
      )
    }
    requireBankAccount(payload.accountIdTo)
    return inv
  }
  // coupon
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new ValidationError('Coupon amount must be greater than zero.')
  }
  if (!payload.accountIdTo) {
    throw new ValidationError(
      'Choose the bank account the coupon is paid to.',
    )
  }
  requireBankAccount(payload.accountIdTo)
  if (
    payload.date < inv.issueDate ||
    payload.date > inv.maturityDate
  ) {
    throw new ValidationError(
      'Coupon date must be between the issue and maturity dates.',
    )
  }
  return inv
}

// Record a buy, redeem or coupon on a bond. The cash amount is derived for
// buys (units × unit price) and redeems (units × face value); coupons carry
// the user-entered amount. Pure; the UI owns mutation timing.
export const recordBondTransaction = (
  store: Store,
  investmentId: string,
  payload: AddBondTransactionPayload,
): BondTransaction => {
  const inv = validateBondTransaction(store, investmentId, payload)
  const amount =
    payload.kind === 'buy'
      ? payload.units * payload.unitPrice
      : payload.kind === 'redeem'
        ? payload.units * inv.faceValuePerUnit
        : payload.amount
  return {
    id: newId(),
    date: payload.date,
    kind: payload.kind,
    units: payload.kind === 'coupon' ? 0 : payload.units,
    unitPrice: payload.kind === 'buy' ? payload.unitPrice : 0,
    accountIdTo: payload.accountIdTo,
    amount,
  }
}

// Drop one transaction from a bond. Undo re-inserts it with
// restoreBondTransaction.
export const removeBondTransaction = (
  store: Store,
  investmentId: string,
  transactionId: string,
): Investment[] =>
  store.investments.map((inv) =>
    inv.id === investmentId && inv.type === 'bond'
      ? {
          ...inv,
          transactions: inv.transactions.filter((t) => t.id !== transactionId),
        }
      : inv,
  )

// Undo support: re-insert a deleted bond transaction at its original slot
// (the over-redemption check reads the transaction list in order, so an undo
// that appended a back-dated entry last would change what is considered
// held). If the slot is now out of range, fall back to the end.
export const restoreBondTransaction = (
  store: Store,
  investmentId: string,
  transaction: BondTransaction,
  index?: number,
): Investment[] =>
  store.investments.map((inv) => {
    if (inv.id !== investmentId || inv.type !== 'bond') return inv
    const next = [...inv.transactions]
    const at =
      index !== undefined && index >= 0 && index <= next.length
        ? index
        : next.length
    next.splice(at, 0, transaction)
    return { ...inv, transactions: next }
  })

// Payments per year implied by the coupon frequency, for the suggested
// coupon amount.
const COUPON_PERIODS_PER_YEAR: Record<CouponFrequency, number> = {
  yearly: 1,
  half_yearly: 2,
  quarterly: 4,
}

// Suggested coupon for one payment: units held × face value × annual rate ÷
// payments per year. A data-entry hint only — the user still enters (and the
// app stores) the amount actually received.
export const suggestedCouponAmount = (inv: BondInvestment): number =>
  (bondUnits(inv) * inv.faceValuePerUnit * (inv.couponRatePct / 100)) /
  COUPON_PERIODS_PER_YEAR[inv.couponFrequency]

export const validateAddInvestment = (
  store: Store,
  payload: AddInvestmentPayload,
): void => {
  if (!Number.isFinite(payload.principal) || payload.principal <= 0) {
    throw new ValidationError('Principal must be greater than zero.')
  }
  const from = store.accounts.find((a) => a.id === payload.fundingAccountId)
  if (!from) {
    throw new ValidationError('Funding account does not exist.')
  }
  if (from.accountType !== 'savings') {
    throw new ValidationError(
      'Investments must be funded from a bank account.',
    )
  }
  if (payload.brokerAccountId) {
    const broker = store.accounts.find((a) => a.id === payload.brokerAccountId)
    if (!broker) {
      throw new ValidationError('Broker account does not exist.')
    }
  }
  if (!payload.startDate || !payload.maturityDate) {
    throw new ValidationError('Start date and maturity date are required.')
  }
  if (payload.maturityDate < payload.startDate) {
    throw new ValidationError(
      'Maturity date must not be before the start date.',
    )
  }
  if (
    payload.interestRatePct !== null &&
    (!Number.isFinite(payload.interestRatePct) || payload.interestRatePct < 0)
  ) {
    throw new ValidationError('Interest rate must be zero or greater.')
  }
}

// True if any action, template or investment still references this account.
// Used to guard deletion right before it happens (e.g. an Undo-restored action
// may have re-created a link since the delete button was shown).
export const hasLinkedRecords = (store: Store, id: string): boolean =>
  store.actions.some(
    (a) => a.accountIdFrom === id || a.accountIdTo === id,
  ) ||
  store.templates.some(
    (t) => t.accountIdFrom === id || t.accountIdTo === id,
  ) ||
  store.investments.some((inv) => {
    if (inv.type === 'fixed_deposit') {
      return inv.fundingAccountId === id || inv.brokerAccountId === id
    }
    if (inv.type === 'recurring_deposit') {
      return inv.fundingAccountId === id || inv.brokerAccountId === id
    }
    if (
      inv.type === 'ppf' ||
      inv.type === 'ssy' ||
      inv.type === 'epf' ||
      inv.type === 'nps'
    ) {
      return inv.fundingAccountId === id
    }
    if (inv.type === 'real_estate') {
      return inv.fundingAccountId === id
    }
    if (isForeignHolding(inv)) {
      // Foreign holdings never name an account.
      return false
    }
    if (inv.type === 'gold') {
      return inv.items.some((it) => it.sold?.accountId === id)
    }
    // Bond and security transactions both name a destination account; only
    // security buys also name a source account.
    return inv.transactions.some(
      (tx) =>
        tx.accountIdTo === id ||
        ('accountIdFrom' in tx && tx.accountIdFrom === id),
    )
  })

export const removeTemplate = (store: Store, id: string): CashFlowTemplate[] =>
  store.templates.filter((t) => t.id !== id)

// ---- Debts (pure helpers; liabilities reduce net worth) ----

// Total repaid on a debt so far.
export const debtPaid = (debt: Debt): number =>
  debt.payments.reduce((sum, p) => sum + p.amount, 0)

// What is still owed on a debt right now. Never goes below zero.
export const debtBalance = (debt: Debt): number =>
  Math.max(0, debt.originalAmount - debtPaid(debt))

// Total repaid on a debt on or before the cutoff (inclusive).
export const debtPaidAsOf = (debt: Debt, cutoffIso: string): number =>
  debt.payments
    .filter((p) => p.date <= cutoffIso)
    .reduce((sum, p) => sum + p.amount, 0)

// What was owed on the debt at the end of the cutoff date. Used for
// historical snapshots (e.g. "net worth at the end of last month").
export const debtBalanceAsOf = (debt: Debt, cutoffIso: string): number =>
  Math.max(0, debt.originalAmount - debtPaidAsOf(debt, cutoffIso))

export const addDebt = (_store: Store, payload: AddDebtPayload): Debt => ({
  id: newId(),
  name: payload.name.trim(),
  category: payload.category,
  currency: payload.currency,
  originalAmount: payload.originalAmount,
  startDate: payload.startDate,
  emiAmount: payload.emiAmount,
  notes: payload.notes,
  payments: [],
})

export const removeDebt = (store: Store, id: string): Debt[] =>
  store.debts.filter((d) => d.id !== id)

// Undo support: re-insert a previously deleted debt at its original slot.
export const restoreDebt = (
  store: Store,
  debt: Debt,
  index?: number,
): Debt[] => {
  const next = [...store.debts]
  const at =
    index !== undefined && index >= 0 && index <= next.length
      ? index
      : next.length
  next.splice(at, 0, debt)
  return next
}

export const validateAddDebt = (
  _store: Store,
  payload: AddDebtPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Debt name is required.')
  }
  if (
    !Number.isFinite(payload.originalAmount) ||
    payload.originalAmount <= 0
  ) {
    throw new ValidationError(
      'Original amount must be greater than zero.',
    )
  }
  if (!payload.startDate) {
    throw new ValidationError('Start date is required.')
  }
  if (
    payload.emiAmount !== null &&
    (!Number.isFinite(payload.emiAmount) || payload.emiAmount <= 0)
  ) {
    throw new ValidationError(
      'EMI amount must be greater than zero, or leave it empty for no EMI.',
    )
  }
}

export const validateAddDebtPayment = (
  store: Store,
  debtId: string,
  payload: AddDebtPaymentPayload,
): void => {
  const debt = store.debts.find((d) => d.id === debtId)
  if (!debt) {
    throw new ValidationError('Debt does not exist.')
  }
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new ValidationError('Payment amount must be greater than zero.')
  }
  if (!payload.date) {
    throw new ValidationError('Payment date is required.')
  }
  // Payments are dated, and the balance at the payment date (not today) is
  // what an overpayment / already-cleared check should use: manual entry
  // often lags, so a payment may be recorded after a later-dated one.
  if (payload.date < debt.startDate) {
    throw new ValidationError(
      'Payment date cannot be before the debt started.',
    )
  }
  const balanceAt =
    debt.originalAmount - debtPaidAsOf(debt, payload.date)
  if (balanceAt <= 0) {
    throw new ValidationError(
      'This debt was already fully paid off by that date.',
    )
  }
  if (payload.amount > balanceAt) {
    throw new ValidationError(
      'Payment cannot be more than the outstanding balance.',
    )
  }
}

// Record a part or full payment against a debt. The kind is derived against
// the outstanding balance AT THE PAYMENT DATE: a payment that clears the
// balance then is 'full'. Pure; the UI owns mutation timing.
export const addDebtPayment = (
  store: Store,
  debtId: string,
  payload: AddDebtPaymentPayload,
): DebtPayment => {
  validateAddDebtPayment(store, debtId, payload)
  const debt = store.debts.find((d) => d.id === debtId)!
  const balanceAt =
    debt.originalAmount - debtPaidAsOf(debt, payload.date)
  const kind: DebtPayment['kind'] = payload.amount >= balanceAt ? 'full' : 'part'
  return {
    id: newId(),
    date: payload.date,
    amount: payload.amount,
    kind,
    notes: payload.notes,
  }
}

// Error types for validation failures.
export class ValidationError extends Error {}

// Single source of truth for the amount-sign rule: a credit-card bill is a
// NEGATIVE amount (the bill drives the card's balance into debt); every other
// action type carries a POSITIVE amount. The amount must also be finite — an
// unparseable (NaN) or non-finite value (e.g. Infinity from a hand-edited
// backup) is never valid. The record/edit/mark-paid forms, template validation
// and the JSON import validator all defer to this predicate so the rule lives
// in exactly one place.
export const isValidAmountFor = (
  type: ActionType,
  amount: number,
): boolean =>
  Number.isFinite(amount) && (type === 'creditBill' ? amount < 0 : amount > 0)

// External payee names already recorded on payments, for form autocomplete.
// Matching is case-insensitive and trimmed, so "landlord ", "Landlord" and
// "LANDLORD" collapse to one suggestion — the most recently used spelling
// wins (actions are read oldest-first). Sorted alphabetically for display.
export const knownPayees = (actions: Action[]): string[] => {
  const latest = new Map<string, string>()
  const ordered = actions
    .filter((a) => a.type === 'payment' && (a.payee ?? '').trim())
    .sort((a, b) => a.date.localeCompare(b.date))
  for (const a of ordered) {
    const payee = (a.payee ?? '').trim()
    latest.set(payee.toLowerCase(), payee)
  }
  return [...latest.values()].sort((a, b) => a.localeCompare(b))
}

export const validateAddAction = (
  store: Store,
  payload: AddActionPayload,
): void => {
  if (payload.type === 'creditBill') {
    // A credit-card bill is recorded as a NEGATIVE amount on the card: the
    // bill makes the card's balance go down (into debt). Paying it off is a
    // regular transfer into the card, which pushes the balance back up.
    if (!isValidAmountFor(payload.type, payload.amount)) {
      throw new ValidationError(
        'A credit card bill must be a negative amount (e.g. -2500).',
      )
    }
    const to = store.accounts.find((a) => a.id === payload.accountIdTo)
    if (!to) {
      throw new ValidationError('Destination account does not exist.')
    }
    if (to.accountType !== 'credit_card') {
      throw new ValidationError(
        'Credit card bills must target a credit card account.',
      )
    }
    return
  }
  if (payload.type === 'payment') {
    // Money leaves a real account (bank account or credit card) and goes to an
    // external payee that is not modelled as an account — only its name is
    // captured, on the transaction itself.
    if (!isValidAmountFor(payload.type, payload.amount)) {
      throw new ValidationError('Amount must be greater than zero.')
    }
    if (!(payload.payee ?? '').trim()) {
      throw new ValidationError('Payee name is required.')
    }
    if (!payload.accountIdFrom) {
      throw new ValidationError('Choose the account to pay from.')
    }
    if (!store.accounts.some((a) => a.id === payload.accountIdFrom)) {
      throw new ValidationError('Source account does not exist.')
    }
    if (payload.accountIdTo !== EXTERNAL_TARGET) {
      throw new ValidationError(
        'A payment to an external payee has no destination account.',
      )
    }
    return
  }
  if (!isValidAmountFor(payload.type, payload.amount)) {
    throw new ValidationError('Amount must be greater than zero.')
  }
  if (!store.accounts.some((a) => a.id === payload.accountIdTo)) {
    throw new ValidationError('Destination account does not exist.')
  }
  if (payload.type === 'transfer') {
    if (
      !payload.accountIdFrom ||
      payload.accountIdFrom === payload.accountIdTo
    ) {
      throw new ValidationError('Transfer requires two different accounts.')
    }
    if (!store.accounts.some((a) => a.id === payload.accountIdFrom)) {
      throw new ValidationError('Source account does not exist.')
    }
  }
}

export const validateAddTemplate = (
  store: Store,
  payload: AddTemplatePayload,
): void => {
  validateAddAction(
    store,
    {
      type: payload.type,
      date: '1970-01-01', // date irrelevant for template validation
      amount: payload.amount,
      currency: payload.currency,
      accountIdFrom: payload.accountIdFrom,
      accountIdTo: payload.accountIdTo,
      sourceLabel: payload.sourceLabel,
      payee: payload.payee,
      notes: payload.notes,
      status: 'auto',
    },
  )
  if (
    !Number.isInteger(payload.dayOfMonth) ||
    payload.dayOfMonth < 1 ||
    payload.dayOfMonth > 31
  ) {
    throw new ValidationError('Recurring day must be between 1 and 31.')
  }
}

export const createTemplate = (
  _store: Store,
  payload: AddTemplatePayload,
): CashFlowTemplate => ({
  id: newId(),
  type: payload.type,
  amount: payload.amount,
  currency: payload.currency,
  accountIdFrom: payload.accountIdFrom,
  accountIdTo: payload.accountIdTo,
  sourceLabel: payload.sourceLabel,
  payee: (payload.payee ?? '').trim(),
  notes: payload.notes,
  dayOfMonth: payload.dayOfMonth,
  status: 'active',
  lastRepeatDate: null,
  dismissedMonths: [],
})

// Update an existing template in place. Identity (id), recurrence status and
// the paid-month bookkeeping (lastRepeatDate) are preserved; every other
// field (amount, day, source/destination, notes) is replaced by the payload,
// so all future pending repeats reflect the new values.
export const updateTemplate = (
  store: Store,
  id: string,
  payload: AddTemplatePayload,
): CashFlowTemplate[] => {
  validateAddTemplate(store, payload)
  return store.templates.map((t) =>
    t.id === id
      ? {
          ...t,
          type: payload.type,
          amount: payload.amount,
          currency: payload.currency,
          accountIdFrom: payload.accountIdFrom,
          accountIdTo: payload.accountIdTo,
          sourceLabel: payload.sourceLabel,
          payee: (payload.payee ?? '').trim(),
          notes: payload.notes,
          dayOfMonth: payload.dayOfMonth,
        }
      : t,
  )
}

export const setTemplateStatus = (
  store: Store,
  id: string,
  status: CashFlowTemplateStatus,
): CashFlowTemplate[] =>
  store.templates.map((t) => (t.id === id ? { ...t, status } : t))

// Records whether a given template already produced (or dismissed) an action
// in this year-month. Paid matches use the persisted templateId, so paying one
// template never suppresses another template's occurrence — even when their
// sourceLabel values are identical or both empty.
const templateHasActionInMonth = (
  store: Store,
  template: CashFlowTemplate,
  yearMonth: string,
): boolean => {
  if (template.lastRepeatDate && yearMonthOf(template.lastRepeatDate) === yearMonth) {
    return true
  }
  if (template.dismissedMonths?.includes(yearMonth)) {
    return true
  }
  return store.actions.some(
    (a) => a.templateId === template.id && yearMonthOf(a.date) === yearMonth,
  )
}

// Generate the pending repeats for a given viewed year-month.
// Pure function. Does NOT mutate the store and does NOT create actions.
export const generatePendingRepeats = (
  store: Store,
  yearMonth: string,
): PendingRepeat[] => {
  const { year, month } = parseYearMonth(yearMonth)
  return store.templates
    .filter((t) => t.status === 'active')
    .filter((t) => !templateHasActionInMonth(store, t, yearMonth))
    .map((t) => {
      const day = clampDayOfMonth(year, month, t.dayOfMonth)
      const isoDate = `${yearMonth}-${String(day).padStart(2, '0')}`
      return {
        id: newId(),
        date: isoDate,
        type: t.type,
        amount: t.amount,
        currency: t.currency,
        accountIdFrom: t.accountIdFrom,
        accountIdTo: t.accountIdTo,
        sourceLabel: t.sourceLabel,
        payee: t.payee ?? '',
        notes: t.notes,
        templateId: t.id,
        status: 'auto' as ActionStatus,
      }
    })
    .sort((a, b) => a.date.localeCompare(b.date))
}

// Promote a pending repeat into a real action that affects balances.
export const markAsPaid = (
  store: Store,
  repeat: PendingRepeat,
): { action: Action; templates: CashFlowTemplate[] } => {
  const action: Action = {
    id: newId(),
    type: repeat.type,
    date: repeat.date,
    amount: repeat.amount,
    currency: repeat.currency,
    accountIdFrom: repeat.accountIdFrom,
    accountIdTo: repeat.accountIdTo,
    sourceLabel: repeat.sourceLabel,
    payee: repeat.payee ?? '',
    notes: repeat.notes,
    status: 'repeated',
    templateId: repeat.templateId,
  }
  const templates = store.templates.map((t) =>
    t.id === repeat.templateId
      ? { ...t, lastRepeatDate: repeat.date }
      : t,
  )
  return { action, templates }
}

// Delete a pending repeat for one month without creating an action. Records
// the month in the template's dismissedMonths so this occurrence is not
// regenerated, without disturbing other months the template may have
// dismissed or paid.
export const deletePendingRepeat = (
  store: Store,
  repeat: PendingRepeat,
): CashFlowTemplate[] =>
  store.templates.map((t) => {
    if (t.id !== repeat.templateId) return t
    const yearMonth = yearMonthOf(repeat.date)
    const dismissed = t.dismissedMonths ?? []
    return {
      ...t,
      dismissedMonths: dismissed.includes(yearMonth)
        ? dismissed
        : [...dismissed, yearMonth],
    }
  })
