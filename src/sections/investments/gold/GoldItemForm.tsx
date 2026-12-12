// Add or edit one physical-gold item: a coin or piece of jewellery with a
// weight in grams and a purity in karats. Purchase date, price and notes are
// stored for reference only; the value is always weight × the current rate
// for the karat.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { GOLD_RATES_PER_GRAM } from '../../../config'
import { GOLD_FORM_LABEL, goldKaratLabel } from '../../../shared/labels'
import { formatCurrency } from '../../../shared/format'
import type { StoreApi } from '../../../core/useStore'
import type { GoldInvestment, GoldItem, GoldItemForm as GoldForm, GoldKarat } from './types'

interface Props {
  store: StoreApi
  investment: GoldInvestment
  // The item being edited, or null when adding a new one.
  item: GoldItem | null
  onClose: () => void
}

const KARATS = Object.keys(GOLD_RATES_PER_GRAM).map(
  (k) => Number(k) as GoldKarat,
)

export const GoldItemForm = ({ store, investment, item, onClose }: Props) => {
  const [name, setName] = useState(item?.name ?? '')
  const [form, setForm] = useState<GoldForm>(item?.form ?? 'coin')
  const [karat, setKarat] = useState<GoldKarat>(item?.karat ?? 22)
  const [weight, setWeight] = useState(item ? String(item.weightGrams) : '')
  const [purchaseDate, setPurchaseDate] = useState(item?.purchaseDate ?? '')
  const [purchasePrice, setPurchasePrice] = useState(
    item?.purchasePrice !== null && item?.purchasePrice !== undefined
      ? String(item.purchasePrice)
      : '',
  )
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [error, setError] = useState<string | null>(null)

  const grams = parseFloat(weight)
  const price = purchasePrice.trim() === '' ? null : parseFloat(purchasePrice)
  const canSave =
    name.trim().length > 0 &&
    Number.isFinite(grams) &&
    grams > 0 &&
    (price === null || (Number.isFinite(price) && price >= 0))

  // Live preview of what this item is worth at the current rates.
  const preview =
    Number.isFinite(grams) && grams > 0
      ? grams * GOLD_RATES_PER_GRAM[karat]
      : null

  const save = () => {
    try {
      const payload = {
        name: name.trim(),
        form,
        karat,
        weightGrams: grams,
        purchaseDate,
        purchasePrice: price,
        notes,
      }
      if (item) {
        store.updateGoldItem(investment.id, item.id, payload)
      } else {
        store.addGoldItem(investment.id, payload)
      }
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the item.')
    }
  }

  return (
    <Modal
      open
      title={item ? `Edit Gold Item – ${item.name}` : 'Add Gold Item'}
      onClose={onClose}
    >
      <div className="field">
        <label htmlFor="gold-item-name">Name *</label>
        <input
          id="gold-item-name"
          value={name}
          aria-required="true"
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Bridal necklace"
        />
      </div>

      <div className="field two-col">
        <div>
          <label htmlFor="gold-item-form">Form</label>
          <select
            id="gold-item-form"
            value={form}
            onChange={(e) => setForm(e.target.value as GoldForm)}
          >
            {(Object.keys(GOLD_FORM_LABEL) as GoldForm[]).map((f) => (
              <option key={f} value={f}>
                {GOLD_FORM_LABEL[f]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="gold-item-karat">Karat *</label>
          <select
            id="gold-item-karat"
            value={karat}
            onChange={(e) => setKarat(Number(e.target.value) as GoldKarat)}
          >
            {KARATS.map((k) => (
              <option key={k} value={k}>
                {goldKaratLabel(k)} —{' '}
                {formatCurrency(GOLD_RATES_PER_GRAM[k])}/g
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="gold-item-weight">Weight (grams) *</label>
        <input
          id="gold-item-weight"
          type="number"
          min="0"
          step="0.001"
          value={weight}
          aria-required="true"
          onChange={(e) => setWeight(e.target.value)}
          placeholder="e.g. 12.5"
        />
        {preview !== null && (
          <p className="muted small">
            Worth {formatCurrency(preview)} at the current {goldKaratLabel(karat)} rate.
          </p>
        )}
      </div>

      <div className="field two-col">
        <div>
          <label htmlFor="gold-item-purchase-date">Purchase date</label>
          <input
            id="gold-item-purchase-date"
            type="date"
            value={purchaseDate}
            onChange={(e) => setPurchaseDate(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="gold-item-purchase-price">Purchase price</label>
          <input
            id="gold-item-purchase-price"
            type="number"
            min="0"
            step="0.01"
            value={purchasePrice}
            onChange={(e) => setPurchasePrice(e.target.value)}
            placeholder="e.g. 60000"
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="gold-item-notes">Notes</label>
        <input
          id="gold-item-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. bought at SVR Jewellers"
        />
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={save}
          disabled={!canSave}
        >
          {item ? 'Save changes' : 'Add item'}
        </button>
      </div>
    </Modal>
  )
}