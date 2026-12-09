import { Link } from 'react-router-dom'
import { useState } from 'react'
import { StoreApi } from '../useStore'
import { CashFlowTemplate, PendingRepeat } from '../types'
import { CashFlowForm } from '../components/CashFlowForm'
import { TemplateForm } from '../components/TemplateForm'
import { TemplateItem } from '../components/TemplateItem'
import { EditTemplateModal } from '../components/EditTemplateModal'
import { MarkPaidModal } from '../components/MarkPaidModal'
import { ActionItem } from '../components/ActionItem'
import { PendingRepeatItem } from '../components/PendingRepeatItem'
import { yearMonthLabel } from '../format'
import { parseYearMonth } from '../storeLogic'

interface Props {
  store: StoreApi
}

const parseViewed = (viewedYearMonth: string): { year: number; month: number } => {
  const { year, month } = parseYearMonth(viewedYearMonth || '0000-00')
  if (year === 0 || month === 0) {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() + 1 }
  }
  return { year, month }
}

export const CashFlowPage = ({ store }: Props) => {
  const { accounts, actions, templates, pendingRepeats, viewedYearMonth, advanceMonth } = store
  const [payingRepeat, setPayingRepeat] = useState<PendingRepeat | null>(null)
  const [editingTemplate, setEditingTemplate] = useState<CashFlowTemplate | null>(null)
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
              <PendingRepeatItem
                key={p.id}
                repeat={p}
                accounts={accounts}
                onDelete={() => store.deletePendingRepeat(p)}
                onMarkPaid={() => setPayingRepeat(p)}
              />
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
          {sorted.map((action) => (
            <ActionItem
              key={action.id}
              action={action}
              accounts={accounts}
              onDelete={() => store.removeAction(action.id)}
            />
          ))}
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
              <TemplateItem
                key={t.id}
                template={t}
                accounts={accounts}
                onEdit={() => setEditingTemplate(t)}
                onToggleStatus={() =>
                  store.setTemplateStatus(t.id, t.status === 'active' ? 'inactive' : 'active')
                }
                onDelete={() => store.removeTemplate(t.id)}
              />
            ))}
          </ul>
        )}
      </section>

      {payingRepeat != null && (
        <MarkPaidModal
          repeat={payingRepeat}
          onClose={() => setPayingRepeat(null)}
          onConfirm={(amount) => {
            const action = store.markAsPaid({ ...payingRepeat, amount })
            if (action) setPayingRepeat(null)
          }}
        />
      )}

      {editingTemplate != null && (
        <EditTemplateModal
          template={editingTemplate}
          accounts={accounts}
          onClose={() => setEditingTemplate(null)}
          onSave={(payload) => {
            store.updateTemplate(editingTemplate.id, payload)
            setEditingTemplate(null)
          }}
        />
      )}
    </div>
  )
}