// Add a bond holding: face-value units with a coupon rate and maturity.
// The initial buy is recorded in the same call (same pattern as funding an
// FD from a bank account).
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { bankAccounts } from '../../accounts/logic'
import { COUPON_FREQUENCY_LABEL } from '../../../shared/labels'
import type { StoreApi } from '../../../core/useStore'
import { CURRENCY } from '../../../config'
import { todayISO } from '../../../shared/format'
import type { CouponFrequency } from './types'

interface Props {
  store: StoreApi
}

export const BondForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [issuer, setIssuer] = useState('')
  const [faceValuePerUnit, setFaceValuePerUnit] = useState('')
  const [couponRatePct, setCouponRatePct] = useState('')
  const [couponFrequency, setCouponFrequency] =
    useState<CouponFrequency>('yearly')
  const [issueDate, setIssueDate] = useState(todayISO())
  const [maturityDate, setMaturityDate] = useState('')
  const [fundingAccountId, setFundingAccountId] = useState('')
  const [initialUnits, setInitialUnits] = useState('')
  const [initialUnitPrice, setInitialUnitPrice] = useState('')
  const [error, setError] = useState<string | null>(null)

  const resetForm = () => {
    setName('')
    setIssuer('')
    setFaceValuePerUnit('')
    setCouponRatePct('')
    setCouponFrequency('yearly')
    setIssueDate(todayISO())
    setMaturityDate('')
    setFundingAccountId('')
    setInitialUnits('')
    setInitialUnitPrice('')
    setError(null)
  }

  const openAdd = () => {
    resetForm()
    setOpen(true)
  }

  const bankAccountsList = bankAccounts(store.accounts)

  const face = parseFloat(faceValuePerUnit)
  const coupon = parseFloat(couponRatePct)
  const units = parseFloat(initialUnits)
  const price = parseFloat(initialUnitPrice)
  const canSave =
    name.trim().length > 0 &&
    Number.isFinite(face) &&
    face > 0 &&
    Number.isFinite(coupon) &&
    coupon >= 0 &&
    maturityDate !== '' &&
    fundingAccountId !== '' &&
    Number.isFinite(units) &&
    units > 0 &&
    Number.isFinite(price) &&
    price >= 0

  const save = () => {
    try {
      store.addBond({
        name: name.trim(),
        currency: CURRENCY,
        issuer: issuer.trim(),
        faceValuePerUnit: face,
        couponRatePct: coupon,
        couponFrequency,
        issueDate,
        maturityDate,
        fundingAccountId,
        initialUnits: units,
        initialUnitPrice: price,
      })
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create bond.')
    }
  }

  return (
    <>
      <button className="btn" onClick={openAdd}>
        + Add Bond
      </button>
      <Modal
        open={open}
        title="Add Investment – Bond"
        onClose={() => setOpen(false)}
      >
        <div className="field">
          <label htmlFor="bond-name">Name *</label>
          <input
            id="bond-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Govt Bond 2029"
          />
        </div>

        <div className="field">
          <label htmlFor="bond-issuer">Issuer</label>
          <input
            id="bond-issuer"
            value={issuer}
            onChange={(e) => setIssuer(e.target.value)}
            placeholder="e.g. Govt of India"
          />
        </div>

        <div className="field two-col">
          <div>
            <label htmlFor="bond-face">Face value / unit *</label>
            <input
              id="bond-face"
              type="number"
              min="0"
              step="0.01"
              value={faceValuePerUnit}
              onChange={(e) => setFaceValuePerUnit(e.target.value)}
              placeholder="e.g. 1000"
            />
          </div>
          <div>
            <label htmlFor="bond-coupon">Coupon rate % p.a. *</label>
            <input
              id="bond-coupon"
              type="number"
              min="0"
              step="0.01"
              value={couponRatePct}
              onChange={(e) => setCouponRatePct(e.target.value)}
              placeholder="e.g. 7.5"
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="bond-frequency">Coupon frequency</label>
          <select
            id="bond-frequency"
            value={couponFrequency}
            onChange={(e) =>
              setCouponFrequency(e.target.value as CouponFrequency)
            }
          >
            {(Object.keys(COUPON_FREQUENCY_LABEL) as CouponFrequency[]).map(
              (freq) => (
                <option key={freq} value={freq}>
                  {COUPON_FREQUENCY_LABEL[freq]}
                </option>
              ),
            )}
          </select>
        </div>
        <div className="field two-col">
          <div>
            <label htmlFor="bond-issue">Issue date</label>
            <input
              id="bond-issue"
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="bond-maturity">Maturity date *</label>
            <input
              id="bond-maturity"
              type="date"
              value={maturityDate}
              onChange={(e) => setMaturityDate(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="bond-funding">Funded from (bank account) *</label>
          <select
            id="bond-funding"
            value={fundingAccountId}
            onChange={(e) => setFundingAccountId(e.target.value)}
          >
            <option value="">Select…</option>
            {bankAccountsList.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          {bankAccountsList.length === 0 && (
            <p className="muted small">
              No bank accounts yet — add one from the Accounts page first.
            </p>
          )}
          <p className="muted small">
            The initial buy is paid from this account.
          </p>
        </div>

        <div className="field two-col">
          <div>
            <label htmlFor="bond-units">Initial units *</label>
            <input
              id="bond-units"
              type="number"
              min="0"
              step="0.01"
              value={initialUnits}
              onChange={(e) => setInitialUnits(e.target.value)}
              placeholder="e.g. 10"
            />
          </div>
          <div>
            <label htmlFor="bond-price">Buy price / unit *</label>
            <input
              id="bond-price"
              type="number"
              min="0"
              step="0.01"
              value={initialUnitPrice}
              onChange={(e) => setInitialUnitPrice(e.target.value)}
              placeholder="e.g. 1000"
            />
          </div>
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
            Add bond
          </button>
        </div>
      </Modal>
    </>
  )
}
