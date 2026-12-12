// Accounts section: bank, broker and credit-card accounts.
export type AccountType = 'savings' | 'credit_card' | 'broker'

export interface Account {
  id: string
  name: string
  bank: string
  accountType: AccountType
  currency: string
  openingBalance: number
}

export interface AddAccountPayload {
  name: string
  bank: string
  currency: string
  openingBalance: number
  accountType?: AccountType // defaults to 'savings'
}

// Store methods the Accounts section exposes to the UI.
export interface AccountsApi {
  accounts: Account[]
  addAccount: (payload: AddAccountPayload) => Account
  removeAccount: (id: string) => void
  moveAccount: (id: string, direction: 'up' | 'down') => void
}