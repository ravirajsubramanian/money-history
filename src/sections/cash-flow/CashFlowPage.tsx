import { Link, useSearchParams } from 'react-router-dom'
import { useMemo, useState } from 'react'
import { StoreApi } from '../../core/useStore'
import type { Action } from './types'
import type { CashFlowTemplate, PendingRepeat } from '../templates/types'
import { CashFlowForm } from './CashFlowForm'
import { monthSummary } from './logic'
import { TemplateForm } from '../templates/TemplateForm'
import { TemplateItem } from '../templates/TemplateItem'
import { EditTemplateModal } from '../templates/EditTemplateModal'
import { EditActionModal } from './EditActionModal'
import { MarkPaidModal } from '../templates/MarkPaidModal'
import { Modal } from '../../ui/Modal'
import { StatCard } from '../../ui/StatCard'
import { ActionItem } from './ActionItem'
import { PendingRepeatItem } from '../templates/PendingRepeatItem'
import { Tip } from '../../ui/Tip'
import { templateName } from '../../shared/labels'
import { formatCurrency, yearMonthLabel } from '../../shared/format'
import { parseYearMonth } from '../../shared/dates'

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

const currentYearMonth = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// Templates sort by whatever names them: a salary's source or a payment's payee.
const templateSortKey = (t: CashFlowTemplate): string =>
  t.sourceLabel || t.payee || ''

type TypeFilter =
  | 'all'
  | 'salary'
  | 'transfer'
  | 'creditBill'
  | 'payment'
  | 'sip'
  | 'donation'
  | 'loanRepayment'

// The history filter bar, in display order.
const TYPE_FILTERS: ReadonlyArray<{ id: TypeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'salary', label: 'Income' },
  { id: 'transfer', label: 'Transfers' },
  { id: 'sip', label: 'SIPs' },
  { id: 'donation', label: 'Donations' },
  { id: 'creditBill', label: 'Card bills' },
  { id: 'payment', label: 'Payments' },
  { id: 'loanRepayment', label: 'Loan repayments' },
]

export const CashFlowPage = ({ store }: Props) => {
  const { accounts, actions, templates, pendingRepeats, viewedYearMonth, advanceMonth } = store
  const [searchParams, setSearchParams] = useSearchParams()
  const accountFilter = searchParams.get('account')
  const [payingRepeat, setPayingRepeat] = useState<PendingRepeat | null>(null)
  const [editingTemplate, setEditingTemplate] = useState<CashFlowTemplate | null>(null)
  const [deletingTemplate, setDeletingTemplate] = useState<CashFlowTemplate | null>(null)
  const [deletingAction, setDeletingAction] = useState<Action | null>(null)
  const [dismissingRepeat, setDismissingRepeat] = useState<PendingRepeat | null>(null)
  const [editingAction, setEditingAction] = useState<Action | null>(null)
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [query, setQuery] = useState('')

  const accountName = (id: string | null): string =>
    accounts.find((a) => a.id === id)?.name ?? ''

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return actions.filter((a) => {
      if (typeFilter !== 'all' && a.type !== typeFilter) return false
      if (accountFilter && a.accountIdFrom !== accountFilter && a.accountIdTo !== accountFilter) {
        return false
      }
      if (q) {
        const haystack = [
          a.sourceLabel,
          a.payee,
          a.notes,
          a.date,
          accountName(a.accountIdFrom),
          accountName(a.accountIdTo),
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions, typeFilter, accountFilter, query, accounts])

  // Group the filtered actions by month, newest month first, with subtotals.
  const groups = useMemo(() => {
    const byMonth = new Map<string, Action[]>()
    for (const a of filtered) {
      const ym = a.date.slice(0, 7)
      const list = byMonth.get(ym)
      if (list) list.push(a)
      else byMonth.set(ym, [a])
    }
    return [...byMonth.entries()]
      .sort((x, y) => y[0].localeCompare(x[0]))
      .map(([ym, items]) => {
        const sorted = [...items].sort(
          (a, b) => b.date.localeCompare(a.date) || (a.id < b.id ? 1 : -1),
        )
        // Group amounts by record currency so mixed-currency months don't
        // combine or relabel values. Each currency gets its own subtotal.
        // Credit-card bills (negative) get their own bucket so they don't
        // pollute the income / moved subtotals.
        const subtotalByCurrency = (match: (a: Action) => boolean) => {
          const sums = new Map<string, number>()
          for (const a of sorted) {
            if (!match(a)) continue
            sums.set(a.currency, (sums.get(a.currency) ?? 0) + a.amount)
          }
          return [...sums.entries()]
        }
        const income = subtotalByCurrency((a) => a.type === 'salary')
        const moved = subtotalByCurrency((a) => a.type === 'transfer')
        const billed = subtotalByCurrency((a) => a.type === 'creditBill')
        const paid = subtotalByCurrency((a) => a.type === 'payment')
        const invested = subtotalByCurrency((a) => a.type === 'sip')
        const donated = subtotalByCurrency((a) => a.type === 'donation')
        const repaid = subtotalByCurrency((a) => a.type === 'loanRepayment')
        return { ym, items: sorted, income, moved, billed, paid, invested, donated, repaid }
      })
  }, [filtered])

  const sortedTemplates = [...templates].sort((a, b) =>
    templateSortKey(a).localeCompare(templateSortKey(b)),
  )

  const go = (delta: number) => {
    const { year, month } = parseViewed(viewedYearMonth)
    const idx = month + delta
    let m = idx
    let y = year
    if (m < 1) { m = 12; y -= 1 }
    if (m > 12) { m = 1; y += 1 }
    advanceMonth(`${y}-${String(m).padStart(2, '0')}`)
  }

  const thisMonth = currentYearMonth()

  // Month summary tiles for the viewed month (see monthSummary for the
  // single-currency assumption).
  const monthSummaryTotals = useMemo(
    () => monthSummary(actions, viewedYearMonth),
    [actions, viewedYearMonth],
  )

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

      <div className="stats-grid equal" role="group" aria-label="Month summary">
        <StatCard label="Income" value={formatCurrency(monthSummaryTotals.income)} />
        <StatCard
          label="Outflows / Transfers"
          value={formatCurrency(monthSummaryTotals.outflow)}
        />
        <StatCard
          label="Net Movement"
          value={
            monthSummaryTotals.net === 0
              ? formatCurrency(0)
              : `${monthSummaryTotals.net > 0 ? '+' : '−'}${formatCurrency(
                  Math.abs(monthSummaryTotals.net),
                )}`
          }
        />
        <StatCard
          label="Pending"
          value={`${pendingRepeats.length} action${
            pendingRepeats.length === 1 ? '' : 's'
          }`}
          sub={yearMonthLabel(viewedYearMonth)}
        />
      </div>

      {/* Pending repeats — not yet paid */}
      <section className="pending-section">
        <div className="pending-header">
          <button className="icon-btn" onClick={() => go(-1)} aria-label="Previous month">◀</button>
          <h2>To pay · {yearMonthLabel(viewedYearMonth)}</h2>
          <button className="icon-btn" onClick={() => go(1)} aria-label="Next month">▶</button>
          <input
            type="month"
            className="month-input"
            value={viewedYearMonth}
            onChange={(e) => e.target.value && advanceMonth(e.target.value)}
            aria-label="Jump to month"
          />
          {viewedYearMonth !== thisMonth && (
            <button
              className="text-link primary"
              onClick={() => advanceMonth(thisMonth)}
            >
              This month
            </button>
          )}
        </div>
        <Tip id="cf-pending-explainer">
          Recurring templates create a payment to act on each month. When you
          have made the payment, hit <strong>Mark as paid</strong> to record it;
          dismiss it if it didn&apos;t happen this month.
        </Tip>
        {pendingRepeats.length === 0 ? (
          <p className="empty">No pending actions for this month.</p>
        ) : (
          <ul className="pending-list">
            {pendingRepeats.map((p) => (
              <PendingRepeatItem
                key={p.id}
                repeat={p}
                accounts={accounts}
                onDelete={() => setDismissingRepeat(p)}
                onMarkPaid={() => {
                  // Clear any stale store error first so the dialog only
                  // shows a refusal from this confirm attempt.
                  store.clearError()
                  setPayingRepeat(p)
                }}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Filters + recorded actions */}
      <section className="history-section">
        <div className="filter-bar">
          <div className="segmented" role="group" aria-label="Filter by type">
            {TYPE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={typeFilter === f.id ? 'selected' : ''}
                onClick={() => setTypeFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="search-input"
            placeholder="Search source, notes, account…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search actions"
          />
          {accountFilter && (
            <span className="filter-chip">
              Account: {accountName(accountFilter) || accountFilter}
              <button
                className="icon-btn"
                aria-label="Clear account filter"
                onClick={() => {
                  searchParams.delete('account')
                  setSearchParams(searchParams)
                }}
              >
                ✕
              </button>
            </span>
          )}
        </div>

        {actions.length === 0 ? (
          <p className="empty">
            No actions recorded yet. Record your first salary income or a transfer.
          </p>
        ) : filtered.length === 0 ? (
          <p className="empty">No actions match your filters.</p>
        ) : (
          groups.map((g) => (
            <div key={g.ym} className="month-group">
              <div className="month-group-header">
                <span className="month-group-label">{yearMonthLabel(g.ym)}</span>
                <span className="month-group-subtotals muted small">
                  {g.income.length > 0 && (<>{g.income.map(([cur, amt]) => <span key={cur}>Income {formatCurrency(amt, cur)}{' '}</span>)}</>)}
                  {g.moved.length > 0 && (<>{g.moved.map(([cur, amt]) => <span key={cur}>Moved {formatCurrency(amt, cur)}{' '}</span>)}</>)}
                  {g.billed.length > 0 && (<>{g.billed.map(([cur, amt]) => <span key={cur}>Billed {formatCurrency(amt, cur)}{' '}</span>)}</>)}
                  {g.paid.length > 0 && (<>{g.paid.map(([cur, amt]) => <span key={cur}>Paid {formatCurrency(amt, cur)}{' '}</span>)}</>)}
                  {g.invested.length > 0 && (<>{g.invested.map(([cur, amt]) => <span key={cur}>SIP {formatCurrency(amt, cur)}{' '}</span>)}</>)}
                  {g.donated.length > 0 && (<>{g.donated.map(([cur, amt]) => <span key={cur}>Donated {formatCurrency(amt, cur)}{' '}</span>)}</>)}
                  {g.repaid.length > 0 && (<>{g.repaid.map(([cur, amt]) => <span key={cur}>Loans {formatCurrency(amt, cur)}{' '}</span>)}</>)}
                  {g.income.length === 0 && g.moved.length === 0 && g.billed.length === 0 && g.paid.length === 0 && g.invested.length === 0 && g.donated.length === 0 && g.repaid.length === 0 && <>{g.items.length} action{g.items.length === 1 ? '' : 's'}</>}
                </span>
              </div>
              <ul className="action-list">
                {g.items.map((action) => (
                  <ActionItem
                    key={action.id}
                    action={action}
                    accounts={accounts}
                    onEdit={() => setEditingAction(action)}
                    onDelete={() => setDeletingAction(action)}
                  />
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      {/* Templates */}
      <section className="templates-section">
        <div className="pending-header">
          <h2>Recurring templates</h2>
          <TemplateForm store={store} />
        </div>
        {sortedTemplates.length === 0 ? (
          <>
            <p className="empty small">No templates yet.</p>
            <Tip id="cf-templates-explainer">
              A recurring template (like your monthly salary or rent) creates a
              reminder each month that you confirm with <strong>Mark as paid</strong>.
              SIP and donation templates are the exception — they record
              themselves on the recurring day.
            </Tip>
          </>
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
                onDelete={() => setDeletingTemplate(t)}
              />
            ))}
          </ul>
        )}
      </section>

      {payingRepeat != null && (
        <MarkPaidModal
          repeat={payingRepeat}
          error={store.error}
          onClose={() => setPayingRepeat(null)}
          onConfirm={(amount) => {
            const action = store.markAsPaid({ ...payingRepeat, amount })
            if (action) {
              setPayingRepeat(null)
              store.notify('Repeat marked paid')
            }
          }}
        />
      )}

      {editingTemplate != null && (
        <EditTemplateModal
          template={editingTemplate}
          accounts={accounts}
          actions={actions}
          investments={store.investments}
          debts={store.debts}
          onClose={() => setEditingTemplate(null)}
          onSave={(payload) => {
            store.updateTemplate(editingTemplate.id, payload)
            setEditingTemplate(null)
            store.notify('Template updated')
          }}
        />
      )}

      {deletingTemplate != null && (
        <Modal
          open
          title={`Delete template – ${
            templateName(deletingTemplate, accounts)
          }?`}
          onClose={() => setDeletingTemplate(null)}
        >
          <p>
            Future monthly reminders for this template will stop. You can undo
            this for a 10 seconds afterwards.
          </p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setDeletingTemplate(null)}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeTemplate(deletingTemplate.id)
                setDeletingTemplate(null)
              }}
            >
              Delete template
            </button>
          </div>
        </Modal>
      )}

      {deletingAction != null && (
        <Modal
          open
          title="Delete action?"
          onClose={() => setDeletingAction(null)}
        >
          <p>
            This recorded action will be removed and the affected account
            balances will change. You can undo this for a 10 seconds
            afterwards.
          </p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setDeletingAction(null)}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeAction(deletingAction.id)
                setDeletingAction(null)
              }}
            >
              Delete action
            </button>
          </div>
        </Modal>
      )}

      {dismissingRepeat != null && (
        <Modal
          open
          title="Dismiss this pending payment?"
          onClose={() => setDismissingRepeat(null)}
        >
          <p>
            The payment for this month will be dismissed without recording it.
            You can undo this for a 10 seconds afterwards.
          </p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setDismissingRepeat(null)}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.deletePendingRepeat(dismissingRepeat)
                setDismissingRepeat(null)
              }}
            >
              Dismiss
            </button>
          </div>
        </Modal>
      )}

      {editingAction != null && (
        <EditActionModal
          action={editingAction}
          accounts={accounts}
          actions={actions}
          investments={store.investments}
          debts={store.debts}
          loanDebtLocked={
            editingAction.type === 'loanRepayment' &&
            store.debts.some((d) =>
              d.payments.some((p) => p.actionId === editingAction.id),
            )
          }
          onClose={() => setEditingAction(null)}
          onSave={(payload) => {
            store.updateAction(editingAction.id, payload)
            setEditingAction(null)
            store.notify('Action updated')
          }}
        />
      )}
    </div>
  )
}