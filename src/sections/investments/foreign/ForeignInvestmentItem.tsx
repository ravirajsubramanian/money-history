// One RSU / foreign-investment holding in the investments list, with the
// value-update modal and its delete confirmation.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency } from '../../../shared/format'
import { FOREIGN_KIND_LABEL } from '../../../shared/labels'
import type { StoreApi } from '../../../core/useStore'
import type { Investment } from '../types'
import { ForeignValueModal } from './ForeignValueModal'
import { EditNameModal } from '../EditNameModal'

interface Props {
  store: StoreApi
  inv: Investment & ({ type: 'rsu' } | { type: 'foreign_investment' })
}

export const ForeignInvestmentItem = ({ store, inv }: Props) => {
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [updatingValue, setUpdatingValue] = useState(false)
  return (
    <li className="account-item">
      <div>
        <div className="account-item-name">
          {inv.name} <span className="badge">{FOREIGN_KIND_LABEL[inv.type]}</span>
        </div>
        <div className="muted small">
          Manually valued · {inv.currency}
        </div>
      </div>
      <div className="account-item-right">
        <div className="account-item-balance">
          {formatCurrency(inv.currentValue, inv.currency)}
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
        <ForeignValueModal
          investment={inv}
          onClose={() => setUpdatingValue(false)}
          onConfirm={(currentValue) => {
            store.updateForeignHoldingValue(inv.id, currentValue)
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
            The holding and its manually entered value will be removed. You can
            undo this for a 10 seconds afterwards.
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