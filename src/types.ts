// Core data types for Money History

export type AccountType = 'savings'

export interface Account {
  id: string
  name: string
  bank: string
  accountType: AccountType
  currency: string
  openingBalance: number
}

export type ActionType = 'salary' | 'transfer'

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
}

export interface Store {
  accounts: Account[]
  actions: Action[]
}

/** Public store API returned by useStore. Returned object identity is stable */
/** across renders; its data fields are mutated in place on updates. */
export interface StoreApi {
  accounts: Account[]
  actions: Action[]
  netWorth: number
  error: string | null
  refresh: () => void
  addAccount: (payload: { name: string; bank: string; currency: string; openingBalance: number }) => Account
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
  }) => Action
  removeAction: (id: string) => void
  reset: () => void
}
