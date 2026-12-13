// Cash-flow section: money movements between accounts, salary income,
// payments to external payees, donations and mutual-fund SIPs.
// 'payment' pays an EXTERNAL payee (landlord, society association, a family
// member, …). Payees are not accounts: only the name captured on the
// transaction is stored, so there is nothing to keep in sync.
// 'donation' gives money to an external cause (named on the transaction).
// 'sip' is a mutual-fund SIP deduction: money leaves a bank account into the
// mutual-fund holding named by investmentId. The units bought are unknown
// until the NAV is entered later (see the securities section's pending-SIP
// to-do); SIPs and donations are the AUTOMATIC action types — their templates
// record themselves on the scheduled day without a "mark as paid".
// 'loanRepayment' repays a tracked debt: it leaves a bank account (named by
// accountIdFrom) and records a matching debt payment, so one "mark as paid"
// covers both manual steps of a repayment. Only templates produce it — the
// manual record form deliberately does not offer it.
export type ActionType =
  | 'salary'
  | 'transfer'
  | 'creditBill'
  | 'payment'
  | 'sip'
  | 'donation'
  | 'loanRepayment'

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
  payee?: string // external payee name, only meaningful for type 'payment' / 'donation'
  investmentId?: string | null // SIP target: the mutual-fund holding receiving the money
  debtId?: string | null // repaid debt, only meaningful for type 'loanRepayment'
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
  payee?: string // external payee name, for type 'payment' / 'donation'
  investmentId?: string | null // SIP target mutual-fund holding, for type 'sip'
  debtId?: string | null // repaid debt, for type 'loanRepayment'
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