// One bond holding in the investments list: its transaction history, the
// record-transaction modal, and its delete confirmations.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency, formatDate } from '../../../shared/format'
import { BOND_KIND_LABEL, COUPON_FREQUENCY_LABEL } from '../../../shared/labels'
import type { StoreApi } from '../../../core/useStore'
import type { Investment } from '../types'
import { bondUnits } from './logic'
import { BondTransactionModal } from './BondTransactionModal'
import { EditNameModal } from '../EditNameModal'
import type { BondTransaction } from './types'

interface Props {
  store: StoreApi
  inv: Investment & { type: 'bond' }
  accountName: (id: string | null) => string
}

export const BondInvestmentItem = ({ store, inv, accountName }: Props) => {
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [recording, setRecording] = useState(false)
  const [deletingTxn, setDeletingTxn] = useState<BondTransaction | null>(null)
  const units = bondUnits(inv)
  return (
    <li className="account-item">
      <div>
        <div className="account-item-name">
          {inv.name} <span className="badge">Bond</span>
        </div>
        <div className="muted small">
          {inv.issuer ? `${inv.issuer} · ` : ''}
          {units} unit{units === 1 ? '' : 's'} held ·{' '}
          {inv.couponRatePct}% p.a. ({COUPON_FREQUENCY_LABEL[inv.couponFrequency]}) ·{' '}
          {inv.currency}
        </div>
        <div className="muted small">
          Matures {formatDate(inv.maturityDate)}
        </div>
        {inv.transactions.length > 0 && (
          <ul className="txn-list muted small">
            {inv.transactions.map((t) => (
              <li key={t.id}>
                {formatDate(t.date)} · {BOND_KIND_LABEL[t.kind]} ·{' '}
                {formatCurrency(t.amount, inv.currency)}
                {t.accountIdTo
                  ? ` · ${accountName(t.accountIdTo)}`
                  : ''}{' '}
                <button
                  className="text-link danger"
                  onClick={() => setDeletingTxn(t)}
                  aria-label={`Delete ${BOND_KIND_LABEL[t.kind]} of ${formatDate(t.date)} on ${inv.name}`}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="account-item-right">
        <div className="account-item-balance">
          {formatCurrency(
            bondUnits(inv) * inv.faceValuePerUnit,
            inv.currency,
          )}
        </div>
        <div className="account-item-actions">
          <button
            className="text-link"
            onClick={() => setRecording(true)}
            aria-label={`Record transaction for ${inv.name}`}
          >
            Record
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
      {deleting && (
        <Modal
          open
          title={`Delete ${inv.name}?`}
          onClose={() => setDeleting(false)}
        >
          <p>
            The bond and its transaction history will be removed. You can undo
            this for a few seconds afterwards.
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
      {recording && (
        <BondTransactionModal
          bond={inv}
          store={store}
          onClose={() => setRecording(false)}
        />
      )}
      {deletingTxn && (
        <Modal
          open
          title="Delete transaction?"
          onClose={() => setDeletingTxn(null)}
        >
          <p>
            The {BOND_KIND_LABEL[deletingTxn.kind].toLowerCase()} of{' '}
            {formatCurrency(deletingTxn.amount, inv.currency)} on{' '}
            {formatDate(deletingTxn.date)} will be removed from {inv.name}.
            You can undo this for a few seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeletingTxn(null)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeBondTransaction(inv.id, deletingTxn.id)
                setDeletingTxn(null)
              }}
            >
              Delete transaction
            </button>
          </div>
        </Modal>
      )}
    </li>
  )
}