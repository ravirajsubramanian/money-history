import { formatCurrency, formatDate } from '../../shared/format'
import { pendingLabel, pendingDetail, actionSign } from '../../shared/labels'
import type { Account } from '../accounts/types'
import type { PendingRepeat } from './types'

interface Props {
  repeat: PendingRepeat
  accounts: Account[]
  onDelete: () => void
  onMarkPaid: () => void
}

export const PendingRepeatItem = ({ repeat, accounts, onDelete, onMarkPaid }: Props) => {
  const label = pendingLabel(repeat, accounts)
  return (
    <li className="pending-item">
      <div className="pending-item-main">
        <div className="pending-item-label">
          {label}
          <span className="pending-badge">pending</span>
        </div>
        <div className="muted small">
          {pendingDetail(repeat, accounts)} · {formatDate(repeat.date)}
          {repeat.notes ? ` · ${repeat.notes}` : ''}
        </div>
      </div>
      <div className="pending-item-right">
        <span className="amount">
          {/* A credit-card bill is already negative, so it gets no sign prefix. */}
          {actionSign(repeat.type)}
          {formatCurrency(repeat.amount, repeat.currency)}
        </span>
        <div className="pending-actions">
          <button className="text-link danger" onClick={onDelete} aria-label={`Delete ${label}`}>
            Delete
          </button>
        </div>
        <button className="btn primary" onClick={onMarkPaid} aria-label={`Mark ${label} as paid`}>
          Mark as paid
        </button>
      </div>
    </li>
  )
}