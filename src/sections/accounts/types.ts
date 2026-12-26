// Accounts section: bank, broker and credit-card accounts.
export type AccountType = 'savings' | 'credit_card' | 'broker'

export interface Account {
  id: string
  name: string
  bank: string
  accountType: AccountType
  currency: string
  openingBalance: number
  // Balance corrections recorded after creation. Optional for records saved
  // before corrections existed; the store normalizer guarantees a well-formed
  // array at load time. The balance derivation applies each correction's
  // delta; old/new are the display snapshot for the history entry.
  corrections?: BalanceCorrection[]
}

// A balance correction: the balance was wrong, the user entered the correct
// one. The delta is what the balance derivation applies; old/new are the
// display snapshot (what the balance was / became when the correction was
// made), kept so the history entry stays readable even as later records
// move the balance on. The delta is computed once, at save time, so the
// derivation never depends on records that may change later.
export interface BalanceCorrection {
  id: string
  date: string // ISO YYYY-MM-DD, the day the correction was recorded
  oldBalance: number
  newBalance: number
  delta: number // newBalance - oldBalance; applied by the derivation
  reason?: string // optional free-text explanation, trimmed
}

export interface CorrectBalancePayload {
  newBalance: number
  reason?: string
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
  correctBalance: (id: string, payload: CorrectBalancePayload) => void
}