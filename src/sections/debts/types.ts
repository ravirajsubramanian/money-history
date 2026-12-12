// Debts section: liabilities (mortgage loans and other loans). Credit cards
// are accounts — they live in the accounts section but are listed in the
// Debts UI — so a credit-card debt category is deliberately absent.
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

// Store methods the Debts section exposes to the UI.
export interface DebtsApi {
  debts: Debt[]
  addDebt: (payload: AddDebtPayload) => Debt
  removeDebt: (id: string) => void
  addDebtPayment: (
    debtId: string,
    payload: AddDebtPaymentPayload,
  ) => DebtPayment
}