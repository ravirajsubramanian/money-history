import { formatCurrency } from '../format'
import { pendingLabel } from './labels'
import type { Account, CashFlowTemplate } from '../types'

interface Props {
  template: CashFlowTemplate
  accounts: Account[]
  onEdit: () => void
  onToggleStatus: () => void
  onDelete: () => void
}

export const TemplateItem = ({ template, accounts, onEdit, onToggleStatus, onDelete }: Props) => {
  const label = pendingLabel(template, accounts)
  const active = template.status === 'active'
  return (
    <li className={`template-item ${active ? '' : 'inactive'}`}>
      <div className="template-item-main">
        <div className="template-item-label">{label}</div>
        <div className="muted small">
          Monthly on the {template.dayOfMonth} · {formatCurrency(template.amount, template.currency)}
        </div>
      </div>
      <div className="template-item-right">
        <button
          className={`text-link ${active ? 'danger' : 'primary'}`}
          onClick={onToggleStatus}
          aria-label={active ? `Pause ${template.sourceLabel}` : `Resume ${template.sourceLabel}`}
        >
          {active ? 'Pause' : 'Resume'}
        </button>
        <button className="text-link" onClick={onEdit} aria-label={`Edit template ${template.sourceLabel}`}>
          Edit
        </button>
        <button
          className="text-link danger"
          onClick={onDelete}
          aria-label={`Delete template ${template.sourceLabel}`}
        >
          Delete
        </button>
      </div>
    </li>
  )
}