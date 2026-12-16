// Record the sale of a gold item: the item stops counting towards net worth
// and the proceeds are paid into a bank account.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { goldItemValue } from './logic'
import { formatCurrency, todayISO } from '../../../shared/format'
import type { StoreApi } from '../../../core/useStore'
import type { GoldInvestment, GoldItem } from './types'

interface Props {
  store: StoreApi
  investment: GoldInvestment
  item: GoldItem
  onClose: () => void
}

export const GoldSaleModal = ({ store, investment, item, onClose }: Props) => {
  const [date, setDate] = useState(todayISO())
  const [accountId, setAccountId] = useState('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)

  const received = parseFloat(amount)
  const canSave =
    date !== '' &&
    accountId !== '' &&
    Number.isFinite(received) &&
    received > 0

  // Only bank accounts in the holding's currency are offered; the store
  // validation still re-checks the account at save time.
  const eligibleAccounts = store.accounts.filter(
    (a) => a.accountType === 'savings' && a.currency === investment.currency,
  )

  const save = () => {
    try {
      store.sellGoldItem(investment.id, item.id, {
        date,
        accountId,
        amount: received,
      })
      store.notify('Sale recorded')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record the sale.')
    }
  }

  return (
    <Modal
      open
      title={`Sell ${item.name || 'Gold item'}`}
      onClose={onClose}
    >
      <p className="muted small">
        {item.name || 'Gold item'} is currently worth{' '}
        {formatCurrency(goldItemValue(item), investment.currency)} at the
        current rates. Selling removes it from your holdings and pays the
        proceeds into a bank account.
      </p>

      <div className="field">
        <label htmlFor="gold-sale-date">Sale date *</label>
        <input
          id="gold-sale-date"
          type="date"
          value={date}
          aria-required="true"
          onChange={(e) => setDate(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="gold-sale-account">
          Proceeds paid to (bank account) *
        </label>
        <select
          id="gold-sale-account"
          value={accountId}
          aria-required="true"
          onChange={(e) => setAccountId(e.target.value)}
        >
          <option value="">Select…</option>
          {eligibleAccounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="gold-sale-amount">Amount received *</label>
        <input
          id="gold-sale-amount"
          type="number"
          min="0"
          step="0.01"
          value={amount}
          aria-required="true"
          onChange={(e) => setAmount(e.target.value)}
          placeholder="e.g. 72000"
        />
      </div>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" onClick={save} disabled={!canSave}>
          Record sale
        </button>
      </div>
    </Modal>
  )
}