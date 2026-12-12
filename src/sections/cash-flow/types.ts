// Cash-flow section: money movements between accounts, salary income and
// payments to external payees.
// 'payment' pays an EXTERNAL payee (landlord, society association, a family
// member, …). Payees are not accounts: only the name captured on the
// transaction is stored, so there is nothing to keep in sync.
export type ActionType = 'salary' | 'transfer' | 'creditBill' | 'payment'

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

// Store methods the Cash Flow section exposes to the UI.
export interface CashFlowApi {
  actions: Action[]
  addAction: (payload: AddActionPayload) => Action
  removeAction: (id: string) => void
  updateAction: (id: string, payload: AddActionPayload) => void
}