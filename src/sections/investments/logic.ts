// Investments section: cross-kind logic that is neither per-kind nor
// valuation. Generic investment CRUD lives here; account-deletion guards
// live in core.
import type { Investment } from './types'
import type { Store } from '../../core/types'

// Undo support: re-insert a previously deleted investment.
export const restoreInvestment = (
  store: Store,
  investment: Investment,
): Investment[] => [...store.investments, investment]

export const removeInvestment = (store: Store, id: string): Investment[] =>
  store.investments.filter((inv) => inv.id !== id)