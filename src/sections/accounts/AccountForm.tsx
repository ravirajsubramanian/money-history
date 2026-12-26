import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
import { StoreApi } from '../../core/useStore'
import { useReopen } from '../../core/reopen'
import { useRoutePath } from '../../core/routePath'
import { CURRENCY } from '../../config'
import { accountFormCopy } from './formLabels'
import type { AccountType } from './types'

interface Props {
  store: StoreApi
}

// The submitted draft, held by the store so an undo can refill the form
// with it even after a route change unmounted this component.
interface AccountDraft {
  name: string
  bank: string
  currency: string
  balance: string
  accountType: AccountType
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

  // The single source of truth for the save gate; the form only requires
  // the name, so that is the only reason ever listed. The reason text names
  // the field as the selected category labels it.
  const copy = accountFormCopy(accountType)
  const missing: string[] =
    name.trim().length === 0 ? [copy.nameRequired] : []

  const routePath = useRoutePath()

  const save = () => {
    if (missing.length > 0) {
      setError(copy.nameRequired)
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
    // Undo rolls the store back, reactivates this route and reopens the
    // form with the submitted draft restored.
    store.notify('Account added', {
      path: routePath,
      form: 'account',
      draft: { name, bank, currency, balance, accountType },
    })
  }

  // An undo reopen refills the fields with the submitted draft; explicit
  // opens above stay fresh.
  useReopen(store, 'account', (draft) => {
    const d = draft as AccountDraft
    setName(d.name)
    setBank(d.bank)
    setCurrency(d.currency)
    setBalance(d.balance)
    setAccountType(d.accountType)
    setError(null)
    setOpen(true)
  })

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
          <label htmlFor="acct-name">{copy.nameLabel}</label>
          <input
            id="acct-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={copy.namePlaceholder}
          />
        </div>
        <div className="field">
          <label htmlFor="acct-bank">{copy.bankLabel}</label>
          <input
            id="acct-bank"
            value={bank}
            onChange={(e) => setBank(e.target.value)}
            placeholder={copy.bankPlaceholder}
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
        <FormIncomplete reasons={missing} />
        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={save}
            disabled={missing.length > 0}
          >
            Add account
          </button>
        </div>
      </Modal>
    </>
  )
}
