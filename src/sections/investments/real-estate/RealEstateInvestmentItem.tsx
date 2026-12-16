// One real-estate holding in the investments list, with the value-update
// modal and its delete confirmation.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency, formatDate } from '../../../shared/format'
import type { StoreApi } from '../../../core/useStore'
import type { Investment } from '../types'
import { investmentValue } from '../valuation'
import { RealEstateValueModal } from './RealEstateValueModal'
import { EditNameModal } from '../EditNameModal'

interface Props {
  store: StoreApi
  inv: Investment & { type: 'real_estate' }
  accountName: (id: string | null) => string
}

export const RealEstateInvestmentItem = ({ store, inv, accountName }: Props) => {
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [updatingValue, setUpdatingValue] = useState(false)
  return (
    <li className="account-item">
      <div>
        <div className="account-item-name">
          {inv.name} <span className="badge">Real estate</span>
        </div>
        <div className="muted small">
          {inv.location ? `${inv.location} · ` : ''}
          {inv.yieldsIncome ? 'Gives rent / returns' : 'No income'} · bought{' '}
          {formatDate(inv.purchaseDate)} for{' '}
          {formatCurrency(inv.purchasePrice, inv.currency)} ·{' '}
          {inv.currency}
        </div>
        <div className="muted small">
          {inv.fundingAccountId
            ? `Funded from ${accountName(inv.fundingAccountId)}`
            : 'No funding transaction'}
          {inv.notes ? ` · ${inv.notes}` : ''}
        </div>
      </div>
      <div className="account-item-right">
        <div className="account-item-balance">
          {formatCurrency(investmentValue(inv), inv.currency)}
        </div>
        <div className="account-item-actions">
          <button
            className="text-link"
            onClick={() => setUpdatingValue(true)}
            aria-label={`Update value of ${inv.name}`}
          >
            Update value
          </button>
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
        <EditNameModal
          store={store}
          inv={inv}
          onClose={() => setEditing(false)}
        />
      )}
      {updatingValue && (
        <RealEstateValueModal
          investment={inv}
          onClose={() => setUpdatingValue(false)}
          onConfirm={(currentValue) => {
            store.updateRealEstateValue(inv.id, currentValue)
            setUpdatingValue(false)
            store.notify('Value updated')
          }}
        />
      )}
      {deleting && (
        <Modal
          open
          title={`Delete ${inv.name}?`}
          onClose={() => setDeleting(false)}
        >
          <p>
            The property will be removed from your investments. You can undo
            this for a 10 seconds afterwards.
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