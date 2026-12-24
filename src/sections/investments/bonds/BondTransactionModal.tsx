// Record a bond transaction: buy more units, redeem units (at maturity or
// early), or record a coupon payment. All cash movements are entered by the
// user; nothing is generated automatically.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { FormIncomplete } from '../../../ui/FormIncomplete'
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
  // One short reason per missing or wrong field — the single source of
  // truth for the save gate. Every kind needs a bank account: buys leave
  // one, redeems and coupons land in one.
  const missing: string[] = []
  if (date === '') {
    missing.push('The date is required.')
  }
  if (accountIdTo === '') {
    missing.push(
      kind === 'buy'
        ? 'Choose the bank account the purchase is paid from.'
        : 'Choose the bank account the payment lands in.',
    )
  }
  if (kind !== 'coupon') {
    if (!Number.isFinite(parsedUnits)) {
      missing.push('Enter the units as a number.')
    } else if (parsedUnits <= 0) {
      missing.push('The units must be greater than zero.')
    }
  }
  if (kind === 'buy') {
    if (!Number.isFinite(parsedPrice)) {
      missing.push('Enter the buy price per unit as a number.')
    } else if (parsedPrice < 0) {
      missing.push('The buy price per unit must be zero or greater.')
    }
  }
  if (kind === 'coupon') {
    if (!Number.isFinite(parsedAmount)) {
      missing.push('Enter the coupon amount as a number.')
    } else if (parsedAmount <= 0) {
      missing.push('The coupon amount must be greater than zero.')
    }
  }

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
          Record transaction
        </button>
      </div>
    </Modal>
  )
}
