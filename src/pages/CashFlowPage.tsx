import { Link } from 'react-router-dom'
import { StoreApi } from '../useStore'
import { Action, Account } from '../types'
import { CashFlowForm } from '../components/CashFlowForm'
import { formatCurrency, formatDate } from '../format'

interface Props {
  store: StoreApi
}

const actionLabel = (action: Action, accounts: Account[]): string => {
  if (action.type === 'salary') {
    return action.sourceLabel || 'Income'
  }
  const from = accounts.find((a) => a.id === action.accountIdFrom)
  const to = accounts.find((a) => a.id === action.accountIdTo)
  return `Transfer${from ? ` from ${from.name}` : ''}${to ? ` to ${to.name}` : ''}`
}

export const CashFlowPage = ({ store }: Props) => {
  const { accounts, actions } = store
  const sorted = [...actions].sort(
    (a, b) => b.date.localeCompare(a.date) || (a.id < b.id ? 1 : -1),
  )

  return (
    <div className="page">
      <div className="page-head">
        <h1>Cash Flow</h1>
        <CashFlowForm store={store} />
      </div>

      {accounts.length === 0 ? (
        <div className="empty empty-big">
          <p>No accounts yet.</p>
          <Link className="btn primary" to="/accounts">
            Add a bank account first
          </Link>
        </div>
      ) : sorted.length === 0 ? (
        <p className="empty">
          No actions recorded yet. Record your first salary income or a transfer.
        </p>
      ) : (
        <ul className="action-list">
          {sorted.map((action) => {
            let cls = 'action-in'
            if (action.type === 'transfer') cls = 'action-transfer'
            return (
              <li key={action.id} className={`action-item ${cls}`}>
                <div className="action-item-main">
                  <div className="action-item-label">{actionLabel(action, accounts)}</div>
                  <div className="muted small">
                    {formatDate(action.date)}
                    {action.notes ? ` · ${action.notes}` : ''}
                  </div>
                </div>
                <div className="action-item-right">
                  <span className="amount">
                    {action.type === 'transfer' ? '·' : action.type === 'salary' ? '+' : '−'}
                    {formatCurrency(action.amount, action.currency)}
                  </span>
                  <button
                    className="text-link danger"
                    onClick={() => store.removeAction(action.id)}
                    aria-label={`Delete ${actionLabel(action, accounts)}`}
                  >
                    Delete
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
