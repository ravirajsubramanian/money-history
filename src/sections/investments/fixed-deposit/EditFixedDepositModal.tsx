// Edit an existing fixed deposit: the same fields as the add form, with the
// deposit's current values pre-filled. Saving replaces the deposit's fields
// (validated by the store); the id and currency never change.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { FormIncomplete } from '../../../ui/FormIncomplete'
import type { StoreApi } from '../../../core/useStore'
import type { InvestmentFormValues } from '../types'
import {
  FixedDepositFields,
  missingFixedDeposit,
  fixedDepositPayload,
  formValuesFromInvestment,
} from './FixedDepositFields'
import type { FixedDepositInvestment } from './types'

interface Props {
  store: StoreApi
  inv: FixedDepositInvestment
  onClose: () => void
}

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

  // The single source of truth for the save gate.
  const missing = missingFixedDeposit(values)

  const save = () => {
    try {
      store.updateInvestment(inv.id, fixedDepositPayload(values))
      store.notify('Changes saved')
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
          Save changes
        </button>
      </div>
    </Modal>
  )
}
