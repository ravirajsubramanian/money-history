// Investments section: cross-kind logic that is neither per-kind nor
// valuation. Generic investment CRUD lives here; account-deletion guards
// live in core.
import type { Investment } from './types'
import type { Store } from '../../core/types'
import { ValidationError } from '../../shared/errors'

// Undo support: re-insert a previously deleted investment.
export const restoreInvestment = (
  store: Store,
  investment: Investment,
): Investment[] => [...store.investments, investment]

export const removeInvestment = (store: Store, id: string): Investment[] =>
  store.investments.filter((inv) => inv.id !== id)

// Validates a rename before it is applied, matching the validate-then-
// mutate shape every other store action follows.
export const validateRenameInvestment = (
  store: Store,
  id: string,
  name: string,
): void => {
  if (!name.trim()) {
    throw new ValidationError('Name is required.')
  }
  const existing = store.investments.find((inv) => inv.id === id)
  if (!existing) {
    throw new ValidationError('Investment does not exist.')
  }
}

// Renames any investment in place (shared by the kinds whose card edit is
// name-only: securities, bonds, gold holdings, real estate, foreign).
// Callers must validate with validateRenameInvestment first.
export const renameInvestment = (
  store: Store,
  id: string,
  name: string,
): Investment[] =>
  store.investments.map((inv) =>
    inv.id === id ? { ...inv, name: name.trim() } : inv,
  )
