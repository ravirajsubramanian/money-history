// Cross-section link checks: which records still reference an account.
import type { Store } from './types'

// True if any action, template or investment still references this account.
// Used to guard deletion right before it happens (e.g. an Undo-restored
// action may have re-created a link since the delete button was shown).
export const hasLinkedRecords = (store: Store, id: string): boolean =>
  store.actions.some(
    (a) => a.accountIdFrom === id || a.accountIdTo === id,
  ) ||
  store.templates.some(
    (t) => t.accountIdFrom === id || t.accountIdTo === id,
  ) ||
  store.investments.some((inv) => {
    if (inv.type === 'fixed_deposit' || inv.type === 'recurring_deposit') {
      return inv.fundingAccountId === id || inv.brokerAccountId === id
    }
    if (
      inv.type === 'ppf' ||
      inv.type === 'ssy' ||
      inv.type === 'epf' ||
      inv.type === 'nps'
    ) {
      return inv.fundingAccountId === id
    }
    if (inv.type === 'real_estate') {
      return inv.fundingAccountId === id
    }
    if (inv.type === 'rsu' || inv.type === 'foreign_investment') {
      // Foreign holdings never name an account.
      return false
    }
    if (inv.type === 'gold') {
      return inv.items.some((it) => it.sold?.accountId === id)
    }
    // Bond and security transactions both name a destination account; only
    // security buys also name a source account.
    return inv.transactions.some(
      (tx) =>
        tx.accountIdTo === id ||
        ('accountIdFrom' in tx && tx.accountIdFrom === id),
    )
  })
