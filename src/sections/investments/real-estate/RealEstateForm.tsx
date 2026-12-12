// Add a real-estate holding. Its value starts at the purchase price and
// only changes through an explicit edit — it never grows on assumptions.
// The purchase may optionally draw from a bank account; "no transaction"
// records a property with no tracked funding.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import type { StoreApi } from '../../../core/useStore'
import { CURRENCY } from '../../../config'
import { todayISO } from '../../../shared/format'

interface Props {
  store: StoreApi
}

export const RealEstateForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  const [purchaseDate, setPurchaseDate] = useState(todayISO())
  const [yieldsIncome, setYieldsIncome] = useState(false)
  const [fundingAccountId, setFundingAccountId] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const resetForm = () => {
    setName('')
    setLocation('')
    setPurchasePrice('')
    setPurchaseDate(todayISO())
    setYieldsIncome(false)
    setFundingAccountId('')
    setNotes('')
    setError(null)
  }

  const openAdd = () => {
    resetForm()
    setOpen(true)
  }

  // Only savings accounts can fund a purchase (validateAddRealEstate
  // rejects anything else), so brokers are not offered here.
  const accounts = store.accounts.filter((a) => a.accountType === 'savings')

  const price = parseFloat(purchasePrice)
  const canSave =
    name.trim().length > 0 &&
    Number.isFinite(price) &&
    price > 0 &&
    purchaseDate !== ''

  const save = () => {
    try {
      store.addRealEstate({
        name: name.trim(),
        currency: CURRENCY,
        yieldsIncome,
        location: location.trim(),
        purchasePrice: price,
        purchaseDate,
        fundingAccountId: fundingAccountId || null,
        notes: notes.trim(),
      })
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create property.')
    }
  }

  return (
    <>
      <button className="btn" onClick={openAdd}>
        + Add Real Estate
      </button>
      <Modal
        open={open}
        title="Add Investment – Real Estate"
        onClose={() => setOpen(false)}
      >
        <div className="field">
          <label htmlFor="re-name">Name *</label>
          <input
            id="re-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Apartment at Whitefield"
          />
        </div>

        <div className="field">
          <label htmlFor="re-location">Location</label>
          <input
            id="re-location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Bengaluru"
          />
        </div>

        <div className="field two-col">
          <div>
            <label htmlFor="re-price">Purchase price *</label>
            <input
              id="re-price"
              type="number"
              min="0"
              step="0.01"
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              placeholder="e.g. 4500000"
            />
          </div>
          <div>
            <label htmlFor="re-date">Purchase date *</label>
            <input
              id="re-date"
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="re-yields">
            <input
              id="re-yields"
              type="checkbox"
              checked={yieldsIncome}
              onChange={(e) => setYieldsIncome(e.target.checked)}
            />{' '}
            Gives rent / returns
          </label>
          <p className="muted small">
            Tick for a property that earns income; leave unticked for one
            that doesn&apos;t. Rent itself is not tracked yet.
          </p>
        </div>

        <div className="field">
          <label htmlFor="re-funding">Funded from (bank account)</label>
          <select
            id="re-funding"
            value={fundingAccountId}
            onChange={(e) => setFundingAccountId(e.target.value)}
          >
            <option value="">No transaction</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <p className="muted small">
            Pick the bank account the purchase came from, or leave it on
            &ldquo;No transaction&rdquo; for a property with no tracked
            funding.
          </p>
        </div>

        <div className="field">
          <label htmlFor="re-notes">Notes</label>
          <input
            id="re-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. registration details, society name…"
          />
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={save}
            disabled={!canSave}
          >
            Add property
          </button>
        </div>
      </Modal>
    </>
  )
}