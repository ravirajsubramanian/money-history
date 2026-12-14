// One EPF / NPS retirement scheme in the investments list, with its delete
// confirmation.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency } from '../../../shared/format'
import { RETIREMENT_LABEL } from '../../../shared/labels'
import type { StoreApi } from '../../../core/useStore'
import type { Investment } from '../types'
import { EditRetirementModal } from './EditRetirementModal'

interface Props {
  store: StoreApi
  inv: Investment & ({ type: 'epf' } | { type: 'nps' })
  accountName: (id: string | null) => string
}

export const RetirementInvestmentItem = ({ store, inv, accountName }: Props) => {
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  return (
    <li className="account-item">
      <div>
        <div className="account-item-name">
          {inv.name} <span className="badge">{RETIREMENT_LABEL[inv.type]}</span>
        </div>
        <div className="muted small">
          funded from {accountName(inv.fundingAccountId)} · {inv.currency}
        </div>
        <div className="muted small">
          {inv.interestRatePct !== null
            ? `${inv.interestRatePct}% p.a. · `
            : ''}
          no maturity date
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
        <EditRetirementModal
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