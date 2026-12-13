// Edit an existing fixed deposit: the same fields as the add form, with the
// deposit's current values pre-filled. Saving replaces the deposit's fields
// (validated by the store); the id and currency never change.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import type { StoreApi } from '../../../core/useStore'
import type { InvestmentFormValues } from '../types'
import {
  FixedDepositFields,
  canSaveFixedDeposit,
  fixedDepositPayload,
} from './FixedDepositFields'
import type { FixedDepositInvestment } from './types'

interface Props {
  store: StoreApi
  inv: FixedDepositInvestment
  onClose: () => void
}

// Pre-fills the shared form-values bag from a stored deposit. A legacy
// deposit without a rate starts with an empty (thus not-yet-savable) rate.
export const formValuesFromInvestment = (
  inv: FixedDepositInvestment,
): InvestmentFormValues => ({
  name: inv.name,
  principal: String(inv.principal),
  monthlyAmount: '',
  termMonths: '',
  fundingAccountId: inv.fundingAccountId,
  brokerAccountId: inv.brokerAccountId ?? '',
  interestRatePct: inv.interestRatePct !== null ? String(inv.interestRatePct) : '',
  startDate: inv.startDate,
  maturityDate: inv.maturityDate,
  interestPayout: inv.interestPayout,
  maturityHandling: inv.maturityHandling,
  currency: inv.currency,
  value: '',
})

export const EditFixedDepositModal = ({ store, inv, onClose }: Props) => {
  const [values, setValues] = useState<InvestmentFormValues>(() =>
    formValuesFromInvestment(inv),
  )
  const [error, setError] = useState<string | null>(null)

  const update = (patch: Partial<InvestmentFormValues>) =>
    setValues((v) => ({ ...v, ...patch }))

  const bankAccounts = store.accounts.filter(
    (a) => a.accountType === 'savings',
  )
  const brokerAccounts = store.accounts.filter(
    (a) => a.accountType === 'broker',
  )

  const save = () => {
    try {
      store.updateInvestment(inv.id, fixedDepositPayload(values))
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update deposit.')
    }
  }

  return (
    <Modal open title={`Edit fixed deposit – ${inv.name}`} onClose={onClose}>
      <div className="field">
        <label htmlFor="inv-name">Name *</label>
        <input
          id="inv-name"
          value={values.name}
          onChange={(e) => update({ name: e.target.value })}
        />
      </div>

      <FixedDepositFields
        values={values}
        update={update}
        bankAccounts={bankAccounts}
        brokerAccounts={brokerAccounts}
      />

      {error && <div className="error-banner">{error}</div>}

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={save}
          disabled={!canSaveFixedDeposit(values)}
        >
          Save changes
        </button>
      </div>
    </Modal>
  )
}