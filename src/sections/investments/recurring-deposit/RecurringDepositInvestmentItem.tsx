// One recurring-deposit holding in the investments list: its deposit
// history, the deposit form, and its delete confirmations.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency, formatDate } from '../../../shared/format'
import type { StoreApi } from '../../../core/useStore'
import type { Investment } from '../types'
import type { RDDeposit } from './types'
import { RDDepositForm } from './RDDepositForm'
import { EditRecurringDepositModal } from './EditRecurringDepositModal'
import { rdDeposited } from './logic'
import {
  INTEREST_PAYOUT_CARD_LABEL,
  MATURITY_HANDLING_CARD_LABEL,
} from '../labels'

interface Props {
  store: StoreApi
  inv: Investment & { type: 'recurring_deposit' }
  accountName: (id: string | null) => string
}

export const RecurringDepositInvestmentItem = ({ store, inv, accountName }: Props) => {
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deletingDeposit, setDeletingDeposit] = useState<RDDeposit | null>(null)
  return (
    <li className="account-item">
      <div>
        <div className="account-item-name">
          {inv.name} <span className="badge">Recurring deposit</span>
        </div>
        <div className="muted small">
          {formatCurrency(inv.monthlyAmount, inv.currency)}/month ×{' '}
          {inv.termMonths} months · funded from{' '}
          {accountName(inv.fundingAccountId)} · {inv.currency}
        </div>
        <div className="muted small">
          {inv.interestRatePct !== null
            ? `${inv.interestRatePct}% p.a. · `
            : ''}
          {INTEREST_PAYOUT_CARD_LABEL[inv.interestPayout]} · matures{' '}
          {formatDate(inv.maturityDate)} ·{' '}
          {MATURITY_HANDLING_CARD_LABEL[inv.maturityHandling]}
        </div>
        {inv.deposits.length > 0 && (
          <ul className="txn-list muted small">
            {inv.deposits.map((dep) => (
              <li key={dep.id}>
                {formatDate(dep.date)} ·{' '}
                {formatCurrency(dep.amount, inv.currency)}{' '}
                <button
                  className="text-link danger"
                  onClick={() => setDeletingDeposit(dep)}
                  aria-label={`Delete deposit of ${formatDate(dep.date)} on ${inv.name}`}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
        <RDDepositForm store={store} investment={inv} />
      </div>
      <div className="account-item-right">
        <div className="account-item-balance">
          {formatCurrency(rdDeposited(inv), inv.currency)}
        </div>
        <div className="account-item-actions">
          <button
            className="text-link"
            onClick={() => setEditing(true)}
            aria-label={`Edit ${inv.name}`}
          >
            Edit
          </button>
          <button
            className="text-link danger"
            onClick={() => setDeleting(true)}
            aria-label={`Delete ${inv.name}`}
          >
            Delete
          </button>
        </div>
      </div>
      {editing && (
        <EditRecurringDepositModal
          store={store}
          inv={inv}
          onClose={() => setEditing(false)}
        />
      )}
      {deletingDeposit && (
        <Modal
          open
          title="Delete this deposit?"
          onClose={() => setDeletingDeposit(null)}
        >
          <p>
            The deposit of {formatCurrency(deletingDeposit.amount, inv.currency)}{' '}
            on {formatDate(deletingDeposit.date)} will go back to the funding
            bank account. You can undo this for a few seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeletingDeposit(null)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeRDDeposit(inv.id, deletingDeposit.id)
                setDeletingDeposit(null)
              }}
            >
              Delete deposit
            </button>
          </div>
        </Modal>
      )}
      {deleting && (
        <Modal
          open
          title={`Delete ${inv.name}?`}
          onClose={() => setDeleting(false)}
        >
          <p>
            The deposits recorded will go back to the funding bank account.
            You can undo this for a few seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeleting(false)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeInvestment(inv.id)
                setDeleting(false)
              }}
            >
              Delete investment
            </button>
          </div>
        </Modal>
      )}
    </li>
  )
}