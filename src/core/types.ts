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
import type { AdvanceTaxPayment, ManualGain, TaxApi, TaxSettings } from '../sections/tax/types'
import type { Goal, ToolsApi, ToolsState } from '../sections/tools/types'
import type { DiaryApi, DiaryItem, DiaryState } from '../sections/diary/types'

export const STORAGE_KEY = 'money-history.v1'

export interface Store {
  accounts: Account[]
  actions: Action[]
  templates: CashFlowTemplate[]
  investments: Investment[]
  debts: Debt[]
  tax: TaxSettings
  tools: ToolsState
  diary: DiaryState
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
  | { kind: 'manual_gain'; item: ManualGain; index: number }
  | { kind: 'goal'; item: Goal; index: number }
  | { kind: 'diary_item'; item: DiaryItem; index: number }

// A completed-operation notification shown as a toast. Every notify() gets a
// fresh id so the toast UI can restart its countdown animation per toast.
export interface Notice {
  id: string
  message: string
}

// A request to reopen an add form after its undo: the store holds the
// submitted draft so the draft and the reopen survive route changes, and
// undo activates the originating route before the form refills its fields
// from the draft.
export interface ReopenRequest {
  // The route path that owns the originating form ('' when unknown — e.g.
  // a test host without a router; the form still refills in place).
  path: string
  // The stable id the originating form matches when it consumes the request
  // (unique per form instance, e.g. carrying the holding id).
  form: string
  // The submitted draft; the reopened form restores its fields from this.
  draft: unknown
}

// Session-only undo support for the last destructive operation.
export interface UndoApi {
  lastDeleted: DeletedRef | null
  undoDelete: () => void
  clearDeleted: () => void
  // The completed-operation notices (add/record/save), newest first. Each
  // keeps its own undo snapshot for its full window, so a newer notice
  // never replaces an earlier operation's available undo.
  notices: Notice[]
  // Show a toast for a just-completed operation. The store snapshot taken
  // before the operation that preceded this call is what undo restores.
  // reopen (optional) lets undo reactivate the originating route and reopen
  // the form with the submitted draft restored.
  notify: (message: string, reopen?: ReopenRequest) => void
  // Undo the notice with this id; returns the reopen request it handed to
  // the form layer (if any) so the UI can activate the originating route.
  undoNotice: (id: string) => ReopenRequest | null
  clearNotice: (id: string) => void
  // Bumped whenever an undo hands a reopen request to the form layer; the
  // reopened forms watch it (and run on mount) to consume the draft.
  reopenTick: number
  // Take the pending reopen request for this form id, if it matches; a
  // request is consumed exactly once.
  takeReopen: (form: string) => ReopenRequest | null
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
    ToolsApi,
    DiaryApi,
    UndoApi {
  netWorth: number
  error: string | null
  // Dismiss the app-level error banner.
  clearError: () => void
  refresh: () => void
  reset: () => void
}