// One fixed-deposit holding in the investments list, with its edit modal
// and delete confirmation.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency, formatDate } from '../../../shared/format'
import type { StoreApi } from '../../../core/useStore'
import type { Investment } from '../types'
import { INTEREST_PAYOUT_CARD_LABEL, MATURITY_HANDLING_CARD_LABEL } from '../labels'
import { EditFixedDepositModal } from './EditFixedDepositModal'

interface Props {
  store: StoreApi
  inv: Investment & { type: 'fixed_deposit' }
  accountName: (id: string | null) => string
}

export const FixedDepositInvestmentItem = ({ store, inv, accountName }: Props) => {
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  return (
    <li className="account-item">
      <div>
        <div className="account-item-name">{inv.name}</div>
        <div className="muted small">
          Fixed deposit · funded from {accountName(inv.fundingAccountId)}
          {inv.brokerAccountId
            ? ` · broker ${accountName(inv.brokerAccountId)}`
            : ''}{' '}
          · {inv.currency}
        </div>
        <div className="muted small">
          {inv.interestRatePct !== null
            ? `${inv.interestRatePct}% p.a. · `
            : ''}
          {INTEREST_PAYOUT_CARD_LABEL[inv.interestPayout]} · matures{' '}
          {formatDate(inv.maturityDate)} ·{' '}
          {MATURITY_HANDLING_CARD_LABEL[inv.maturityHandling]}
        </div>
      </div>
      <div className="account-item-right">
        <div className="account-item-balance">
          {formatCurrency(inv.principal, inv.currency)}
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
        <EditFixedDepositModal
          store={store}
          inv={inv}
          onClose={() => setEditing(false)}
        />
      )}
      {deleting && (
        <Modal
          open
          title={`Delete ${inv.name}?`}
          onClose={() => setDeleting(false)}
        >
          <p>
            The principal will go back to the funding bank account. You can
            undo this for a few seconds afterwards.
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