// Core data types for Money History

export type AccountType = 'savings' | 'credit_card' | 'fixed_deposit'

export interface Account {
  id: string
  name: string
  bank: string
  accountType: AccountType
  currency: string
  openingBalance: number
}

export type ActionType = 'salary' | 'transfer' | 'creditBill' | 'fixedDeposit'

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
  accountIdTo: string
  sourceLabel: string // e.g. "Acme Corp" for salary, or "From X to Y" for transfer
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
  accountIdTo: string
  sourceLabel: string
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
  accountIdTo: string
  sourceLabel: string
  notes: string
  templateId: string
  status: ActionStatus // 'auto' while pending
}

export interface Store {
  accounts: Account[]
  actions: Action[]
  templates: CashFlowTemplate[]
}

/** A record of the last destructive operation, so the UI can offer undo. */
export type DeletedRef =
  | { kind: 'action'; item: Action }
  | { kind: 'account'; item: Account; index: number }
  | { kind: 'template'; item: CashFlowTemplate }
  | { kind: 'repeat'; item: PendingRepeat }

/** Public store API returned by useStore. Returned object identity is stable
** across renders; its data fields are mutated in place on updates. */
export interface StoreApi {
  accounts: Account[]
  actions: Action[]
  templates: CashFlowTemplate[]
  pendingRepeats: PendingRepeat[]
  viewedYearMonth: string // ISO YYYY-MM, the month the pending repeats are for
  netWorth: number
  error: string | null
  refresh: () => void
  addAccount: (payload: AddAccountPayload) => Account
  removeAccount: (id: string) => void
  addAction: (payload: {
    type: ActionType
    date: string
    amount: number
    currency: string
    accountIdFrom: string | null
    accountIdTo: string
    sourceLabel: string
    notes: string
    status?: ActionStatus
  }) => Action
  removeAction: (id: string) => void
  updateAction: (id: string, payload: AddActionPayload) => void
  moveAccount: (id: string, direction: 'up' | 'down') => void
  importStore: (next: Store) => void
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
  accountIdTo: string
  sourceLabel: string
  notes: string
  status?: ActionStatus
}

export interface AddTemplatePayload {
  type: ActionType
  dayOfMonth: number
  amount: number
  currency: string
  accountIdFrom: string | null
  accountIdTo: string
  sourceLabel: string
  notes: string
}
