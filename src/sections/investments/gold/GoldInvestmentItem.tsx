// One gold holding in the investments list: its item list, the add/edit
// item and sale modals, and its delete confirmations.
import { useRef, useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency, formatDate, formatUnits } from '../../../shared/format'
import {
  GOLD_COLOR_LABEL,
  GOLD_FORM_LABEL,
  goldKaratLabel,
} from '../../../shared/labels'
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
    open: boolean // false = saved; kept mounted so an undo can reopen it
    // Bumped on every explicit open so the form remounts with a fresh
    // draft; the undo reopen keeps the same nonce, preserving its draft.
    nonce: number
  } | null>(null)
  const openNonce = useRef(0)
  const openGoldItemForm = (item: GoldItem | null) => {
    openNonce.current += 1
    setGoldItemForm({ item, open: true, nonce: openNonce.current })
  }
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
              {it.name || 'Gold item'} · {GOLD_FORM_LABEL[it.form]} ·{' '}
              {it.color ? `${GOLD_COLOR_LABEL[it.color]} · ` : ''}
              {goldKaratLabel(it.karat)} · {formatUnits(it.weightGrams)} g ·{' '}
              {it.sold
                ? `sold ${formatDate(it.sold.date)} for ${formatCurrency(it.sold.amount, inv.currency)}`
                : formatCurrency(goldItemValue(it), inv.currency)}
              {it.purchasePrice !== null
                ? ` · bought for ${formatCurrency(it.purchasePrice, inv.currency)}`
                : ''}
              {it.broker ? ` · broker ${it.broker}` : ''}
              {it.storage ? ` · stored: ${it.storage}` : ''}
              {it.photos ? ` · photos: ${it.photos}` : ''}
              {it.notes ? ` · ${it.notes}` : ''}{' '}
              <button
                className="text-link"
                onClick={() => openGoldItemForm(it)}
                aria-label={`Edit ${it.name || 'gold item'}`}
              >
                Edit
              </button>
              {!it.sold && (
                <>
                  {' '}
                  <button
                    className="text-link"
                    onClick={() => setSellingGold(it)}
                    aria-label={`Sell ${it.name || 'gold item'}`}
                  >
                    Sell
                  </button>
                </>
              )}{' '}
              <button
                className="text-link danger"
                onClick={() => setDeletingGoldItem(it)}
                aria-label={`Delete ${it.name || 'gold item'}`}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
        <button
          className="text-link"
          onClick={() => openGoldItemForm(null)}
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
          key={`${goldItemForm.item?.id ?? 'new'}-${goldItemForm.nonce}`}
          open={goldItemForm.open}
          store={store}
          investment={inv}
          item={goldItemForm.item}
          onClose={() => setGoldItemForm(null)}
          onSaved={() => {
            // Keep the draft mounted and offer a 10-second undo: undoing
            // rolls the store back and reopens the form filled in.
            setGoldItemForm((f) => (f ? { ...f, open: false } : f))
            store.notify(
              goldItemForm.item ? 'Gold item updated' : 'Gold item added',
              () => setGoldItemForm((f) => (f ? { ...f, open: true } : f)),
            )
          }}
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
          title={`Delete ${deletingGoldItem.name || 'gold item'}?`}
          onClose={() => setDeletingGoldItem(null)}
        >
          <p>
            The gold item and its details will be removed from {inv.name}. You
            can undo this for a 10 seconds afterwards.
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