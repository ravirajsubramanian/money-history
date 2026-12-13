import { formatCurrency, formatDate } from '../../shared/format'
import { actionLabel, actionSign } from '../../shared/labels'
import type { Account } from '../accounts/types'
import type { Action } from './types'

interface Props {
  action: Action
  accounts: Account[]
  onEdit: () => void
  onDelete: () => void
}

export const ActionItem = ({ action, accounts, onEdit, onDelete }: Props) => {
  const cls =
    action.type === 'creditBill' ||
    action.type === 'payment' ||
    action.type === 'donation' ||
    action.type === 'loanRepayment'
      ? 'action-out'
      : action.type === 'transfer' || action.type === 'sip'
        ? 'action-transfer'
        : 'action-in'
  return (
    <li className={`action-item ${cls}`}>
      <div className="action-item-main">
        <div className="action-item-label">{actionLabel(action, accounts)}</div>
        <div className="muted small">
          {formatDate(action.date)}
          {action.status === 'repeated' && <span className="badge">repeated</span>}
          {action.status === 'auto' && (
            <span className="badge">auto</span>
          )}
          {action.notes ? ` · ${action.notes}` : ''}
        </div>
      </div>
      <div className="action-item-right">
        <span className="amount">
          {/* A credit-card bill is already negative, so it gets no sign prefix. */}
          {actionSign(action.type)}
          {formatCurrency(action.amount, action.currency)}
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