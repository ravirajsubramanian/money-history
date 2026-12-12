// Recurring templates: reusable, parameterised descriptions of recurring
// cash-flow actions and the pending repeats generated from them.
import type { Action, ActionType, ActionStatus } from '../cash-flow/types'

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

// Store methods the Templates section exposes to the UI.
export interface TemplatesApi {
  templates: CashFlowTemplate[]
  pendingRepeats: PendingRepeat[]
  viewedYearMonth: string // ISO YYYY-MM, the month the pending repeats are for
  createTemplate: (payload: AddTemplatePayload) => CashFlowTemplate
  updateTemplate: (id: string, payload: AddTemplatePayload) => void
  markAsPaid: (repeat: PendingRepeat) => Action | null
  deletePendingRepeat: (repeat: PendingRepeat) => void
  setTemplateStatus: (id: string, status: CashFlowTemplateStatus) => void
  removeTemplate: (id: string) => void
  advanceMonth: (yearMonth: string) => void
}