import { formatCurrency, formatDate } from '../format'
import { actionLabel } from './labels'
import type { Account, Action } from '../types'

interface Props {
  action: Action
  accounts: Account[]
  onEdit: () => void
  onDelete: () => void
}

export const ActionItem = ({ action, accounts, onEdit, onDelete }: Props) => {
  const cls =
    action.type === 'creditBill' || action.type === 'payment'
      ? 'action-out'
      : action.type === 'transfer'
        ? 'action-transfer'
        : 'action-in'
  return (
    <li className={`action-item ${cls}`}>
      <div className="action-item-main">
        <div className="action-item-label">{actionLabel(action, accounts)}</div>
        <div className="muted small">
          {formatDate(action.date)}
          {action.status === 'repeated' && <span className="badge">repeated</span>}
          {action.notes ? ` · ${action.notes}` : ''}
        </div>
      </div>
      <div className="action-item-right">
        <span className="amount">
          {action.type === 'creditBill' ? (
            // Already negative; formatCurrency renders the minus sign.
            formatCurrency(action.amount, action.currency)
          ) : (
            <>
              {action.type === 'transfer'
                ? '·'
                : action.type === 'payment'
                  ? '−'
                  : '+'}
              {formatCurrency(action.amount, action.currency)}
            </>
          )}
        </span>
        <button className="text-link" onClick={onEdit} aria-label={`Edit ${actionLabel(action, accounts)}`}>
          Edit
        </button>
        <button
          className="text-link danger"
          onClick={onDelete}
          aria-label={`Delete ${actionLabel(action, accounts)}`}
        >
          Delete
        </button>
      </div>
    </li>
  )
}