// One gold holding in the investments list: its item list, the add/edit
// item and sale modals, and its delete confirmations.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency, formatDate, formatUnits } from '../../../shared/format'
import { GOLD_FORM_LABEL, goldKaratLabel } from '../../../shared/labels'
import type { StoreApi } from '../../../core/useStore'
import type { Investment } from '../types'
import { goldHoldingValue, goldItemValue } from './logic'
import { GoldItemForm } from './GoldItemForm'
import { GoldSaleModal } from './GoldSaleModal'
import { EditNameModal } from '../EditNameModal'
import type { GoldItem } from './types'

interface Props {
  store: StoreApi
  inv: Investment & { type: 'gold' }
}

export const GoldInvestmentItem = ({ store, inv }: Props) => {
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [goldItemForm, setGoldItemForm] = useState<{
    item: GoldItem | null // null = adding a new item
  } | null>(null)
  const [sellingGold, setSellingGold] = useState<GoldItem | null>(null)
  const [deletingGoldItem, setDeletingGoldItem] = useState<GoldItem | null>(
    null,
  )
  return (
    <li className="account-item">
      <div>
        <div className="account-item-name">
          {inv.name} <span className="badge">Gold</span>
        </div>
        <div className="muted small">
          {inv.items.length} item{inv.items.length === 1 ? '' : 's'} ·{' '}
          {inv.currency}
        </div>
        <ul className="txn-list muted small">
          {inv.items.map((it) => (
            <li key={it.id}>
              {it.name} · {GOLD_FORM_LABEL[it.form]} ·{' '}
              {goldKaratLabel(it.karat)} · {formatUnits(it.weightGrams)} g ·{' '}
              {it.sold
                ? `sold ${formatDate(it.sold.date)} for ${formatCurrency(it.sold.amount, inv.currency)}`
                : formatCurrency(goldItemValue(it), inv.currency)}
              {it.purchasePrice !== null
                ? ` · bought for ${formatCurrency(it.purchasePrice, inv.currency)}`
                : ''}
              {it.notes ? ` · ${it.notes}` : ''}{' '}
              <button
                className="text-link"
                onClick={() => setGoldItemForm({ item: it })}
                aria-label={`Edit ${it.name}`}
              >
                Edit
              </button>
              {!it.sold && (
                <>
                  {' '}
                  <button
                    className="text-link"
                    onClick={() => setSellingGold(it)}
                    aria-label={`Sell ${it.name}`}
                  >
                    Sell
                  </button>
                </>
              )}{' '}
              <button
                className="text-link danger"
                onClick={() => setDeletingGoldItem(it)}
                aria-label={`Delete ${it.name}`}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
        <button
          className="text-link"
          onClick={() => setGoldItemForm({ item: null })}
          aria-label={`Add gold item to ${inv.name}`}
        >
          + Add item
        </button>
      </div>
      <div className="account-item-right">
        <div className="account-item-balance">
          {formatCurrency(goldHoldingValue(inv), inv.currency)}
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
        <EditNameModal
          store={store}
          inv={inv}
          onClose={() => setEditing(false)}
        />
      )}
      {goldItemForm && (
        <GoldItemForm
          store={store}
          investment={inv}
          item={goldItemForm.item}
          onClose={() => setGoldItemForm(null)}
        />
      )}
      {sellingGold && (
        <GoldSaleModal
          store={store}
          investment={inv}
          item={sellingGold}
          onClose={() => setSellingGold(null)}
        />
      )}
      {deletingGoldItem && (
        <Modal
          open
          title={`Delete ${deletingGoldItem.name}?`}
          onClose={() => setDeletingGoldItem(null)}
        >
          <p>
            The gold item and its details will be removed from {inv.name}. You
            can undo this for a few seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeletingGoldItem(null)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeGoldItem(inv.id, deletingGoldItem.id)
                setDeletingGoldItem(null)
              }}
            >
              Delete item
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
            The gold holding and all its items will be removed. You can undo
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
    </li>
  )
}