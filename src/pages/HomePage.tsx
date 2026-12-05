import { useMemo } from 'react'
import { StoreApi } from '../useStore'
import { accountBalance } from '../storeLogic'
import { NetWorth } from '../components/NetWorth'
import { AccountForm } from '../components/AccountForm'
import { formatCurrency } from '../format'

interface Props {
  store: StoreApi
}

export const HomePage = ({ store }: Props) => {
  const { accounts, actions } = store
  const bal = useMemo(() => {
    const b: Record<string, number> = {}
    for (const a of accounts) b[a.id] = accountBalance(a, actions)
    return b
  }, [accounts, actions])

  return (
    <div className="page">
      <div className="page-head">
        <h1>Dashboard</h1>
      </div>

      <NetWorth accounts={accounts} actions={actions} />

      <section className="widget">
        <div className="widget-row">
          <h2 className="widget-title">Accounts</h2>
          <AccountForm store={store} />
        </div>

        {accounts.length === 0 ? (
          <p className="empty">
            No accounts yet. Add your first savings bank account to start tracking net worth.
          </p>
        ) : (
          <ul className="account-list">
            {accounts.map((a) => (
              <li key={a.id} className="account-item">
                <div>
                  <div className="account-item-name">
                    {a.name}
                    {a.bank ? <span className="muted"> · {a.bank}</span> : null}
                  </div>
                  <div className="muted small">
                    {a.accountType} · {a.currency}
                  </div>
                </div>
                <div className="account-item-balance">
                  {formatCurrency(bal[a.id], a.currency)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
