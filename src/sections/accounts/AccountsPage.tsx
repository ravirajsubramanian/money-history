import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { StoreApi } from '../../core/useStore'
import { accountBalance, bankAccounts } from './logic'
import { isForeignHolding } from '../investments/foreign/logic'
import { AccountForm } from './AccountForm'
import { Modal } from '../../ui/Modal'
import { formatCurrency } from '../../shared/format'
import { accountTypeLabel } from '../../shared/labels'
import type { Account } from './types'

interface Props {
  store: StoreApi
}

export const AccountsPage = ({ store }: Props) => {
  const { accounts: allAccounts, actions, templates, investments } = store
  const [confirmDelete, setConfirmDelete] = useState<Account | null>(null)

  // Credit cards live in the Debts section under Investments & Debts; this
  // page lists bank accounts only.
  const accounts = bankAccounts(allAccounts)

  const bal = useMemo(() => {
    const b: Record<string, number> = {}
    for (const a of accounts) b[a.id] = accountBalance(a, actions, investments)
    return b
  }, [accounts, actions, investments])

  const linkedCount = (id: string) =>
    actions.filter((a) => a.accountIdFrom === id || a.accountIdTo === id).length +
    templates.filter((t) => t.accountIdFrom === id || t.accountIdTo === id).length

  // Investments (FD funding, bond buy/redeem/coupon, gold sale proceeds,
  // real-estate purchases and security buy/redeem transactions) also tie
  // money to an account and block deletion.
  const investmentRefCount = (id: string) =>
    investments.reduce((sum, inv) => {
      if (inv.type === 'fixed_deposit' || inv.type === 'recurring_deposit') {
        return sum + (inv.fundingAccountId === id || inv.brokerAccountId === id ? 1 : 0)
      }
      if (
        inv.type === 'ppf' ||
        inv.type === 'ssy' ||
        inv.type === 'epf' ||
        inv.type === 'nps'
      ) {
        return sum + (inv.fundingAccountId === id ? 1 : 0)
      }
      if (inv.type === 'real_estate') {
        return sum + (inv.fundingAccountId === id ? 1 : 0)
      }
      if (inv.type === 'gold') {
        return sum + inv.items.filter((it) => it.sold?.accountId === id).length
      }
      // RSUs and foreign investments never name an account.
      if (isForeignHolding(inv)) {
        return sum
      }
      return (
        sum +
        inv.transactions.filter(
          (tx) =>
            tx.accountIdTo === id ||
            ('accountIdFrom' in tx && tx.accountIdFrom === id),
        ).length
      )
    }, 0)

  const deleteBlocked = (id: string) =>
    linkedCount(id) > 0 || investmentRefCount(id) > 0

  return (
    <div className="page">
      <div className="page-head">
        <h1>Accounts</h1>
        <AccountForm store={store} />
      </div>

      <p className="muted small page-hint">
        Credit cards added from this page are not listed above — they are
        shown under Debts on the Investments &amp; Debts page.
      </p>

      {accounts.length === 0 ? (
        <p className="empty">
          No bank accounts yet. Add a savings bank account to get started.
          Credit cards are listed under Debts on the Investments &amp; Debts
          page.
        </p>
      ) : (
        <ul className="account-list">
          {accounts.map((a, idx) => (
            <li key={a.id} className="account-item">
              <div>
                <div className="account-item-name">{a.name}</div>
                <div className="muted small">
                  {a.bank || 'No bank'} ·{' '}
                  {accountTypeLabel(a.accountType)} ·{' '}
                  {a.currency} · opening{' '}
                  {formatCurrency(a.openingBalance, a.currency)}
                </div>
                <div className="muted small">
                  {linkedCount(a.id)} linked record{linkedCount(a.id) === 1 ? '' : 's'} ·{' '}
                  <Link to={`/cash-flow?account=${encodeURIComponent(a.id)}`}>View activity</Link>
                </div>
              </div>
              <div className="account-item-right">
                <div className="account-item-actions">
                  <button
                    className="icon-btn"
                    disabled={idx === 0}
                    onClick={() => store.moveAccount(a.id, 'up')}
                    aria-label={`Move ${a.name} up`}
                    title="Move up"
                  >
                    ▲
                  </button>
                  <button
                    className="icon-btn"
                    disabled={idx === accounts.length - 1}
                    onClick={() => store.moveAccount(a.id, 'down')}
                    aria-label={`Move ${a.name} down`}
                    title="Move down"
                  >
                    ▼
                  </button>
                </div>
                <div
                  className={`account-item-balance ${bal[a.id] < 0 ? 'negative' : ''}`}
                >
                  {formatCurrency(bal[a.id], a.currency)}
                </div>
                <div className="account-item-actions">
                  {deleteBlocked(a.id) ? (
                    <span
                      className="muted small"
                      title="Delete its linked actions, templates or investments first"
                    >
                      Linked — cannot delete
                    </span>
                  ) : (
                    <button
                      className="text-link danger"
                      onClick={() => setConfirmDelete(a)}
                      aria-label={`Delete ${a.name}`}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {confirmDelete && (
        <Modal
          open
          title={`Delete ${confirmDelete.name}?`}
          onClose={() => setConfirmDelete(null)}
        >
          <p>
            You can undo this for a 10 seconds afterwards. Accounts with linked
            actions or templates cannot be deleted.
          </p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setConfirmDelete(null)}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeAccount(confirmDelete.id)
                setConfirmDelete(null)
              }}
            >
              Delete account
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}