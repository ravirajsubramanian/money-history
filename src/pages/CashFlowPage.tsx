import { Link } from 'react-router-dom'
import { useState } from 'react'
import { StoreApi } from '../useStore'
import { Action, Account, PendingRepeat, CashFlowTemplate } from '../types'
import { CashFlowForm } from '../components/CashFlowForm'
import { TemplateForm } from '../components/TemplateForm'
import { Modal } from '../components/Modal'
import { formatCurrency, formatDate, yearMonthLabel } from '../format'
import { parseYearMonth } from '../storeLogic'

interface Props {
  store: StoreApi
}

const MarkPaidModal = ({
  open,
  repeat,
  onClose,
  onConfirm,
}: {
  open: boolean
  repeat: PendingRepeat
  onClose: () => void
  onConfirm: (amount: number) => void
}) => {
  const [value, setValue] = useState<string>(() => repeat.amount.toString())

  if (!open) return null

  return (
    <Modal open={open} title={`Mark as paid – ${pendingLabel(repeat, [])}`} onClose={onClose}>
      <div className="field">
        <label htmlFor="mark-paid-amount">Amount for this month</label>
        <input
          id="mark-paid-amount"
          type="number"
          min="0"
          step="0.01"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        <p className="muted small">
          Only this month&apos;s payment is affected. The template stays unchanged.
        </p>
      </div>
      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={() => {
            const amount = parseFloat(value)
            if (!(amount > 0)) return
            onConfirm(amount)
          }}
        >
          Mark as paid
        </button>
      </div>
    </Modal>
  )
}

const actionLabel = (action: Action, accounts: Account[]): string => {
  if (action.type === 'salary') {
    return action.sourceLabel || 'Income'
  }
  const from = accounts.find((a) => a.id === action.accountIdFrom)
  const to = accounts.find((a) => a.id === action.accountIdTo)
  return `Transfer${from ? ` from ${from.name}` : ''}${to ? ` to ${to.name}` : ''}`
}

const pendingLabel = (p: PendingRepeat | CashFlowTemplate, accounts: Account[]): string => {
  if (p.type === 'salary') return p.sourceLabel || 'Income'
  const from = accounts.find((a) => a.id === p.accountIdFrom)
  const to = accounts.find((a) => a.id === p.accountIdTo)
  return `Transfer${from ? ` from ${from.name}` : ''}${to ? ` to ${to.name}` : ''}`
}

const parseViewed = (viewedYearMonth: string): { year: number; month: number } => {
  const { year, month } = parseYearMonth(viewedYearMonth || '0000-00')
  if (year === 0 || month === 0) {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() + 1 }
  }
  return { year, month }
}

// Human-readable description used by the pending list subline (transfer
// direction, or salary source).
const pendingDetail = (p: PendingRepeat | CashFlowTemplate, accounts: Account[]): string => {
  if (p.type === 'salary') {
    return p.sourceLabel ? `${p.sourceLabel} salary` : 'Salary'
  }
  const from = accounts.find((a) => a.id === p.accountIdFrom)
  const to = accounts.find((a) => a.id === p.accountIdTo)
  return `${from ? from.name : 'Account'} → ${to ? to.name : 'Account'}`
}

export const CashFlowPage = ({ store }: Props) => {
  const { accounts, actions, templates, pendingRepeats, viewedYearMonth, advanceMonth } = store
  const [editing, setEditing] = useState<PendingRepeat | null>(null)
  const sorted = [...actions].sort(
    (a, b) => b.date.localeCompare(a.date) || (a.id < b.id ? 1 : -1),
  )
  const sortedTemplates = [...templates].sort((a, b) => a.sourceLabel.localeCompare(b.sourceLabel))

  const go = (delta: number) => {
    const { year, month } = parseViewed(viewedYearMonth)
    const idx = month + delta
    let m = idx
    let y = year
    if (m < 1) { m = 12; y -= 1 }
    if (m > 12) { m = 1; y += 1 }
    advanceMonth(`${y}-${String(m).padStart(2, '0')}`)
  }

  if (accounts.length === 0) {
    return (
      <div className="page">
        <div className="page-head">
          <h1>Cash Flow</h1>
          <CashFlowForm store={store} />
        </div>
        <div className="empty empty-big">
          <p>No accounts yet.</p>
          <Link className="btn primary" to="/accounts">
            Add a bank account first
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Cash Flow</h1>
        <CashFlowForm store={store} />
      </div>

      {/* Pending repeats — not yet paid */}
      <section className="pending-section">
        <div className="pending-header">
          <button className="icon-btn" onClick={() => go(-1)} aria-label="Previous month">◀</button>
          <h2>Pending for {yearMonthLabel(viewedYearMonth)}</h2>
          <button className="icon-btn" onClick={() => go(1)} aria-label="Next month">▶</button>
        </div>
        {pendingRepeats.length === 0 ? (
          <p className="empty">No pending actions for this month.</p>
        ) : (
          <ul className="pending-list">
            {pendingRepeats.map((p) => (
              <li key={p.id} className="pending-item">
                <div className="pending-item-main">
                  <div className="pending-item-label">
                    {pendingLabel(p, accounts)}
                    <span className="pending-badge">pending</span>
                  </div>
                  <div className="muted small">
                    {pendingDetail(p, accounts)} · {formatDate(p.date)}
                    {p.notes ? ` · ${p.notes}` : ''}
                  </div>
                </div>
                <div className="pending-item-right">
                  <span className="amount">
                    {p.type === 'salary' ? '+' : '·'}
                    {formatCurrency(p.amount, p.currency)}
                  </span>
                  <div className="pending-actions">
                    <button
                      className="text-link danger"
                      onClick={() => store.deletePendingRepeat(p)}
                      aria-label={`Delete ${pendingLabel(p, accounts)}`}
                    >
                      Delete
                    </button>
                  </div>
                  <button
                    className="btn primary"
                    onClick={() => setEditing(p)}
                    aria-label={`Mark ${pendingLabel(p, accounts)} as paid`}
                  >
                    Mark as paid
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recorded actions */}
      {sorted.length === 0 ? (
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
                    {action.status === 'repeated' && <span className="badge">repeated</span>}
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

      {/* Templates */}
      <section className="templates-section">
        <div className="pending-header">
          <h2>Recurring templates</h2>
          <TemplateForm store={store} />
        </div>
        {sortedTemplates.length === 0 ? (
          <p className="empty small">No templates yet.</p>
        ) : (
          <ul className="template-list">
            {sortedTemplates.map((t) => (
              <li key={t.id} className={`template-item ${t.status === 'inactive' ? 'inactive' : ''}`}>
                <div className="template-item-main">
                  <div className="template-item-label">{pendingLabel(t, accounts)}</div>
                  <div className="muted small">
                    Monthly on the {t.dayOfMonth} · {formatCurrency(t.amount, t.currency)}
                  </div>
                </div>
                <div className="template-item-right">
                  <button
                    className={`text-link ${t.status === 'active' ? 'danger' : 'primary'}`}
                    onClick={() =>
                      store.setTemplateStatus(t.id, t.status === 'active' ? 'inactive' : 'active')
                    }
                    aria-label={t.status === 'active' ? `Pause ${t.sourceLabel}` : `Resume ${t.sourceLabel}`}
                  >
                    {t.status === 'active' ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    className="text-link danger"
                    onClick={() => store.removeTemplate(t.id)}
                    aria-label={`Delete template ${t.sourceLabel}`}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {editing != null && (
        <MarkPaidModal
          open
          repeat={editing}
          onClose={() => setEditing(null)}
          onConfirm={(amount) => {
            store.markAsPaid({ ...editing, amount })
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}
