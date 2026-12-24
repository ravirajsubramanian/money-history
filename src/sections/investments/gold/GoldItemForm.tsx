// Add or edit one physical-gold item. Mandatory: weight in grams, karat and
// gold colour. Optional: item identity (name), stock broker / dealer,
// storage, photo links, purchase attributes and notes — all stored for
// reference only; the value is always weight × the current rate for the
// karat.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { FormIncomplete } from '../../../ui/FormIncomplete'
import { GOLD_RATES_PER_GRAM } from '../../../config'
import {
  GOLD_COLOR_LABEL,
  GOLD_FORM_LABEL,
  goldKaratLabel,
} from '../../../shared/labels'
import { formatCurrency } from '../../../shared/format'
import type { StoreApi } from '../../../core/useStore'
import type {
  GoldInvestment,
  GoldItem,
  GoldItemDraft,
  GoldItemForm as GoldForm,
  GoldKarat,
  GoldColor,
} from './types'
import { GOLD_COLORS } from './logic'

interface Props {
  store: StoreApi
  investment: GoldInvestment
  // The item being edited, or null when adding a new one.
  item: GoldItem | null
  // A submitted draft to refill an add-form with when an undo reopens it.
  // Ignored when editing an existing item.
  draft?: GoldItemDraft
  // Called with the submitted draft after a save; the parent decides what
  // the toast offers (an undo reopen carries the draft back).
  onSaved?: (draft: GoldItemDraft) => void
  onClose: () => void
}

const KARATS = Object.keys(GOLD_RATES_PER_GRAM).map(
  (k) => Number(k) as GoldKarat,
)

export const GoldItemForm = ({
  store,
  investment,
  item,
  draft,
  onSaved,
  onClose,
}: Props) => {
  // An add-form initialised from an undo-reopen draft keeps its submitted
  // values; every other open starts fresh.
  const [name, setName] = useState(item?.name ?? draft?.name ?? '')
  const [form, setForm] = useState<GoldForm>(item?.form ?? draft?.form ?? 'coin')
  const [karat, setKarat] = useState<GoldKarat>(
    item?.karat ?? draft?.karat ?? 22,
  )
  const [weight, setWeight] = useState(
    item ? String(item.weightGrams) : (draft?.weight ?? ''),
  )
  const [color, setColor] = useState<GoldColor | ''>(
    item?.color ?? draft?.color ?? '',
  )
  const [broker, setBroker] = useState(item?.broker ?? draft?.broker ?? '')
  const [storage, setStorage] = useState(
    item?.storage ?? draft?.storage ?? '',
  )
  const [photos, setPhotos] = useState(item?.photos ?? draft?.photos ?? '')
  const [purchaseDate, setPurchaseDate] = useState(
    item?.purchaseDate ?? draft?.purchaseDate ?? '',
  )
  const [purchasePrice, setPurchasePrice] = useState(
    item?.purchasePrice !== null && item?.purchasePrice !== undefined
      ? String(item.purchasePrice)
      : (draft?.purchasePrice ?? ''),
  )
  const [notes, setNotes] = useState(item?.notes ?? draft?.notes ?? '')
  const [error, setError] = useState<string | null>(null)

  const grams = parseFloat(weight)
  const price = purchasePrice.trim() === '' ? null : parseFloat(purchasePrice)
  // One short reason per missing or wrong field — the single source of
  // truth for the save gate. Weight, karat and colour are mandatory;
  // the purchase price is optional but must be a non-negative number.
  const missing: string[] = []
  if (!Number.isFinite(grams)) {
    missing.push('Enter the weight as a number.')
  } else if (grams <= 0) {
    missing.push('The weight must be greater than zero.')
  }
  if (color === '') {
    missing.push('Choose the gold colour.')
  }
  if (price !== null && !Number.isFinite(price)) {
    missing.push('Enter the purchase price as a number.')
  } else if (price !== null && price < 0) {
    missing.push('The purchase price must be zero or greater.')
  }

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
        color: color || null,
        broker,
        storage,
        photos,
        purchaseDate,
        purchasePrice: price,
        notes,
      }
      if (item) {
        store.updateGoldItem(investment.id, item.id, payload)
      } else {
        store.addGoldItem(investment.id, payload)
      }
      if (onSaved) {
        onSaved({
          name,
          form,
          karat,
          weight,
          color,
          broker,
          storage,
          photos,
          purchaseDate,
          purchasePrice,
          notes,
        })
      } else {
        onClose()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the item.')
    }
  }

  return (
    <Modal
      open
      title={item ? `Edit Gold Item – ${item.name || 'Gold item'}` : 'Add Gold Item'}
      onClose={onClose}
    >
      <div className="field">
        <label htmlFor="gold-item-name">Item identity</label>
        <input
          id="gold-item-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Bridal necklace (optional)"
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
            aria-required="true"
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
        <label htmlFor="gold-item-color">Gold colour *</label>
        <select
          id="gold-item-color"
          value={color}
          aria-required="true"
          onChange={(e) => setColor(e.target.value as GoldColor | '')}
        >
          <option value="">Select…</option>
          {(GOLD_COLORS as readonly GoldColor[]).map((c) => (
            <option key={c} value={c}>
              {GOLD_COLOR_LABEL[c]}
            </option>
          ))}
        </select>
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

      <div className="field">
        <label htmlFor="gold-item-broker">Stock broker / dealer</label>
        <input
          id="gold-item-broker"
          value={broker}
          onChange={(e) => setBroker(e.target.value)}
          placeholder="e.g. SVR Jewellers (optional)"
        />
      </div>

      <div className="field">
        <label htmlFor="gold-item-storage">Storage</label>
        <input
          id="gold-item-storage"
          value={storage}
          onChange={(e) => setStorage(e.target.value)}
          placeholder="e.g. bank locker, home (optional)"
        />
      </div>

      <div className="field">
        <label htmlFor="gold-item-photos">Photos</label>
        <input
          id="gold-item-photos"
          value={photos}
          onChange={(e) => setPhotos(e.target.value)}
          placeholder="photo links, comma-separated (optional)"
        />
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

      <FormIncomplete reasons={missing} />

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={save}
          disabled={missing.length > 0}
        >
          {item ? 'Save changes' : 'Add item'}
        </button>
      </div>
    </Modal>
  )
}