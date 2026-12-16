// Record a bond transaction: buy more units, redeem units (at maturity or
// early), or record a coupon payment. All cash movements are entered by the
// user; nothing is generated automatically.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { bankAccounts } from '../../accounts/logic'
import { bondUnits, suggestedCouponAmount } from './logic'
import { BOND_KIND_LABEL } from '../../../shared/labels'
import type { StoreApi } from '../../../core/useStore'
import { formatCurrency, todayISO } from '../../../shared/format'
import type { BondInvestment, BondKind } from './types'

interface Props {
  bond: BondInvestment
  store: StoreApi
  onClose: () => void
}

export const BondTransactionModal = ({ bond, store, onClose }: Props) => {
  const [kind, setKind] = useState<BondKind>('coupon')
  const [date, setDate] = useState(todayISO())
  const [units, setUnits] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [amount, setAmount] = useState('')
  const [accountIdTo, setAccountIdTo] = useState('')
  const [error, setError] = useState<string | null>(null)

  const bankAccountsList = bankAccounts(store.accounts)

  const parsedUnits = parseFloat(units)
  const parsedPrice = parseFloat(unitPrice)
  const parsedAmount = parseFloat(amount)
  // Every kind needs a bank account: buys leave one, redeems and coupons
  // land in one.
  const canSave =
    date !== '' &&
    accountIdTo !== '' &&
    (kind === 'buy'
      ? Number.isFinite(parsedUnits) &&
        parsedUnits > 0 &&
        Number.isFinite(parsedPrice) &&
        parsedPrice >= 0
      : kind === 'redeem'
        ? Number.isFinite(parsedUnits) && parsedUnits > 0
        : Number.isFinite(parsedAmount) && parsedAmount > 0)

  const suggested = suggestedCouponAmount(bond)

  const save = () => {
    try {
      store.recordBondTransaction(bond.id, {
        date,
        kind,
        units: kind === 'coupon' ? 0 : parsedUnits,
        unitPrice: kind === 'buy' ? parsedPrice : 0,
        accountIdTo,
        amount: kind === 'coupon' ? parsedAmount : 0,
      })
      store.notify('Bond transaction recorded')
      onClose()
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not record transaction.',
      )
    }
  }

  return (
    <Modal open title={`Record transaction – ${bond.name}`} onClose={onClose}>
      <div className="field">
        <label>Transaction</label>
        <div className="segmented">
          {(Object.keys(BOND_KIND_LABEL) as BondKind[]).map((k) => (
            <button
              key={k}
              type="button"
              className={`segmented-btn ${kind === k ? 'active' : ''}`}
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {BOND_KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="bond-txn-date">Date</label>
        <input
          id="bond-txn-date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>

      {kind !== 'coupon' && (
        <div className="field">
          <label htmlFor="bond-txn-units">
            Units {kind === 'redeem' ? `(held: ${bondUnits(bond)})` : '*'}
          </label>
          <input
            id="bond-txn-units"
            type="number"
            min="0"
            step="0.01"
            value={units}
            onChange={(e) => setUnits(e.target.value)}
          />
        </div>
      )}

      {kind === 'buy' && (
        <div className="field">
          <label htmlFor="bond-txn-price">Buy price / unit *</label>
          <input
            id="bond-txn-price"
            type="number"
            min="0"
            step="0.01"
            value={unitPrice}
            onChange={(e) => setUnitPrice(e.target.value)}
          />
        </div>
      )}

      {kind === 'coupon' && (
        <div className="field">
          <label htmlFor="bond-txn-amount">Coupon amount *</label>
          <input
            id="bond-txn-amount"
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Interest received"
          />
          {suggested > 0 && (
            <p className="muted small">
              Suggested from the coupon terms:{' '}
              <button
                type="button"
                className="text-link"
                onClick={() => setAmount(String(suggested))}
              >
                {formatCurrency(suggested)}
              </button>
            </p>
          )}
        </div>
      )}

      <div className="field">
        <label htmlFor="bond-txn-account">
          {kind === 'buy'
            ? 'Paid from (bank account) *'
            : 'Paid to (bank account) *'}
        </label>
        <select
          id="bond-txn-account"
          value={accountIdTo}
          onChange={(e) => setAccountIdTo(e.target.value)}
        >
          <option value="">Select…</option>
          {bankAccountsList.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" onClick={save} disabled={!canSave}>
          Record transaction
        </button>
      </div>
    </Modal>
  )
}
