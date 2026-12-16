// Core store composition: the persisted store shape, the public store API
// (composed from every section's API), and the undo bookkeeping.
import type { Account } from '../sections/accounts/types'
import type { AccountsApi } from '../sections/accounts/types'
import type { Action } from '../sections/cash-flow/types'
import type { CashFlowApi } from '../sections/cash-flow/types'
import type {
  CashFlowTemplate,
  PendingRepeat,
  TemplatesApi,
} from '../sections/templates/types'
import type { Debt, DebtPayment } from '../sections/debts/types'
import type { DebtsApi } from '../sections/debts/types'
import type { Investment } from '../sections/investments/types'
import type { InvestmentsApi } from '../sections/investments/types'
import type { BondTransaction } from '../sections/investments/bonds/types'
import type { RDDeposit } from '../sections/investments/recurring-deposit/types'
import type { GoldItem } from '../sections/investments/gold/types'
import type { SecurityTransaction } from '../sections/investments/securities/types'
import type { AdvanceTaxPayment, TaxApi, TaxSettings } from '../sections/tax/types'

export const STORAGE_KEY = 'money-history.v1'

export interface Store {
  accounts: Account[]
  actions: Action[]
  templates: CashFlowTemplate[]
  investments: Investment[]
  debts: Debt[]
  tax: TaxSettings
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
  | {
      kind: 'action'
      item: Action
      // A deleted SIP whose NAV purchase was recorded: the purchase was
      // removed alongside the action so net worth stays consistent, and undo
      // restores both — at the purchase's original index, so the prior
      // same-day valuation order comes back.
      sipPurchase?: {
        investmentId: string
        item: SecurityTransaction
        index: number
      }
      // A deleted loan repayment recorded its debt payment alongside the
      // action; undo restores both together (at the payment's original slot).
      debtPayment?: {
        debtId: string
        item: DebtPayment
        index: number
      }
    }
  | { kind: 'account'; item: Account; index: number }
  | { kind: 'template'; item: CashFlowTemplate }
  | { kind: 'repeat'; item: PendingRepeat }
  | { kind: 'investment'; item: Investment }
  | { kind: 'bond_transaction'; investmentId: string; item: BondTransaction; index: number }
  | { kind: 'rd_deposit'; investmentId: string; item: RDDeposit; index: number }
  | { kind: 'gold_item'; investmentId: string; item: GoldItem; index: number }
  | { kind: 'transaction'; investmentId: string; index: number; item: SecurityTransaction }
  | { kind: 'debt'; item: Debt; index: number }
  | { kind: 'advance_tax'; item: AdvanceTaxPayment; index: number }

// A completed-operation notification shown as a toast. Every notify() gets a
// fresh id so the toast UI can restart its countdown animation per toast.
export interface Notice {
  id: string
  message: string
}

// Session-only undo support for the last destructive operation.
export interface UndoApi {
  lastDeleted: DeletedRef | null
  undoDelete: () => void
  clearDeleted: () => void
  // The latest completed-operation notice (add/record/save), if any.
  notice: Notice | null
  // Show a toast for a just-completed operation. The store snapshot taken
  // before the operation that preceded this call is what undo restores.
  // afterUndo (optional) runs after the undo — add forms use it to reopen
  // their modal with the draft still filled in.
  notify: (message: string, afterUndo?: () => void) => void
  undoNotice: () => void
  clearNotice: () => void
}

/** Public store API returned by useStore: every section's API plus the
** app-level meta (net worth, errors, refresh, reset). Returned object
** identity is stable across renders; its data fields are mutated in place
** on updates. */
export interface StoreApi
  extends
    AccountsApi,
    CashFlowApi,
    TemplatesApi,
    DebtsApi,
    InvestmentsApi,
    TaxApi,
    UndoApi {
  netWorth: number
  error: string | null
  refresh: () => void
  reset: () => void
}