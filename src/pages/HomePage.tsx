import { useMemo } from 'react'
import { StoreApi } from '../useStore'
import { accountBalance } from '../storeLogic'
import { NetWorth } from '../components/NetWorth'
import { AccountForm } from '../components/AccountForm'
import { DataPanel } from '../components/DataPanel'
import { Tip } from '../components/Tip'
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

  // This calendar month's activity, for the summary strip.
  const month = useMemo(() => {
    const d = new Date()
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    let income = 0
    let transferred = 0
    for (const a of actions) {
      if (!a.date.startsWith(ym)) continue
      if (a.type === 'salary') income += a.amount
      else transferred += a.amount
    }
    return { income, transferred, pending: store.pendingRepeats.length }
  }, [actions, store.pendingRepeats])

  const totalBalance = useMemo(
    () => accounts.reduce((sum, a) => sum + bal[a.id], 0),
    [accounts, bal],
  )

  return (
    <div className="page">
      <div className="page-head">
        <h1>Dashboard</h1>
      </div>

      <NetWorth accounts={accounts} actions={actions} />

      {accounts.length > 0 && (
        <section className="widget month-strip" aria-label="This month">
          <span>
            <strong>{formatCurrency(month.income)}</strong> income
          </span>
          <span className="muted">·</span>
          <span>
            <strong>{formatCurrency(month.transferred)}</strong> moved between
            accounts
          </span>
          <span className="muted">·</span>
          <span>
            <strong>{month.pending}</strong> pending
          </span>
        </section>
      )}

      {accounts.length > 0 && actions.length === 0 && (
        <Tip id="home-no-actions">
          You haven&apos;t recorded any money movements yet. Go to{' '}
          <strong>Cash Flow</strong> to record your salary or a transfer.
        </Tip>
      )}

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
          <>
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
                  <div
                    className={`account-item-balance ${bal[a.id] < 0 ? 'negative' : ''}`}
                  >
                    {formatCurrency(bal[a.id], a.currency)}
                  </div>
                </li>
              ))}
            </ul>
            <div className="account-total">
              <span className="muted small">Total</span>
              <span className="account-total-value">
                {formatCurrency(totalBalance)}
              </span>
            </div>
          </>
        )}
      </section>

      <DataPanel store={store} />
    </div>
  )
}