import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { StoreApi } from '../../core/useStore'
import { CURRENCY } from '../../config'
import type { AccountType } from './types'

interface Props {
  store: StoreApi
}

export const AccountForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [bank, setBank] = useState('')
  const [currency, setCurrency] = useState(CURRENCY)
  const [balance, setBalance] = useState('0')
  const [accountType, setAccountType] = useState<AccountType>('savings')
  const [error, setError] = useState<string | null>(null)

  const resetForm = () => {
    setName('')
    setBank('')
    setCurrency(CURRENCY)
    setBalance('0')
    setAccountType('savings')
    setError(null)
  }

  const openAdd = () => {
    resetForm()
    setOpen(true)
  }

  const canSave = name.trim().length > 0

  const save = () => {
    if (!canSave) {
      setError('Account name is required.')
      return
    }
    store.addAccount({
      name: name.trim(),
      bank: bank.trim(),
      currency,
      openingBalance: parseFloat(balance) || 0,
      accountType,
    })
    setOpen(false)
    // Undo rolls the store back and reopens this form with the draft still
    // filled in.
    store.notify('Account added', () => setOpen(true))
  }

  return (
    <>
      <button className="btn" onClick={openAdd}>
        + Add Account
      </button>
      <Modal open={open} title="Add Account" onClose={() => setOpen(false)}>
        <div className="field">
          <label>Account kind</label>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${accountType === 'savings' ? 'active' : ''}`}
              aria-pressed={accountType === 'savings'}
              onClick={() => setAccountType('savings')}
            >
              Bank account
            </button>
            <button
              type="button"
              className={`segmented-btn ${accountType === 'credit_card' ? 'active' : ''}`}
              aria-pressed={accountType === 'credit_card'}
              onClick={() => setAccountType('credit_card')}
            >
              Credit card
            </button>
            <button
              type="button"
              className={`segmented-btn ${accountType === 'broker' ? 'active' : ''}`}
              aria-pressed={accountType === 'broker'}
              onClick={() => setAccountType('broker')}
            >
              Stock broker
            </button>
          </div>
          {accountType === 'credit_card' && (
            <p className="muted small">
              Credit cards are listed under Debts on the Investments &amp;
              Debts page.
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor="acct-name">Account name *</label>
          <input
            id="acct-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. HDFC Savings"
          />
        </div>
        <div className="field">
          <label htmlFor="acct-bank">Bank</label>
          <input
            id="acct-bank"
            value={bank}
            onChange={(e) => setBank(e.target.value)}
            placeholder="e.g. HDFC Bank"
          />
        </div>
        <div className="field">
          <label htmlFor="acct-currency">Currency</label>
          <input
            id="acct-currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            placeholder={CURRENCY}
          />
        </div>
        <div className="field">
          <label htmlFor="acct-balance">Opening balance</label>
          <input
            id="acct-balance"
            type="number"
            min="0"
            step="0.01"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
          />
        </div>
        {error && <div className="error-banner">{error}</div>}
        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={!canSave}>
            Add account
          </button>
        </div>
      </Modal>
    </>
  )
}
