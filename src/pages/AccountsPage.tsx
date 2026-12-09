import { useMemo } from 'react'
import { StoreApi } from '../useStore'
import { accountBalance } from '../storeLogic'
import { AccountForm } from '../components/AccountForm'
import { formatCurrency } from '../format'

interface Props {
  store: StoreApi
}

export const AccountsPage = ({ store }: Props) => {
  const { accounts, actions, templates } = store
  const bal = useMemo(() => {
    const b: Record<string, number> = {}
    for (const a of accounts) b[a.id] = accountBalance(a, actions)
    return b
  }, [accounts, actions])

  const deleteBlocked = (id: string) =>
    actions.some((a) => a.accountIdFrom === id || a.accountIdTo === id) ||
    templates.some((t) => t.accountIdFrom === id || t.accountIdTo === id)

  return (
    <div className="page">
      <div className="page-head">
        <h1>Accounts</h1>
        <AccountForm store={store} />
      </div>

      {accounts.length === 0 ? (
        <p className="empty">
          No accounts yet. Add a savings bank account to get started.
        </p>
      ) : (
        <ul className="account-list">
          {accounts.map((a) => (
            <li key={a.id} className="account-item">
              <div>
                <div className="account-item-name">{a.name}</div>
                <div className="muted small">
                  {a.bank || 'No bank'} · {a.accountType} · {a.currency} · opening{' '}
                  {formatCurrency(a.openingBalance, a.currency)}
                </div>
              </div>
              <div className="account-item-right">
                <div className="account-item-balance">
                  {formatCurrency(bal[a.id], a.currency)}
                </div>
                <div className="account-item-actions">
                  <button
                    className={`text-link ${deleteBlocked(a.id) ? 'disabled' : 'danger'}`}
                    disabled={deleteBlocked(a.id)}
                    onClick={() => store.removeAccount(a.id)}
                    aria-label={`Delete ${a.name}`}
                    title={deleteBlocked(a.id) ? 'Account has linked actions or templates' : ''}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
