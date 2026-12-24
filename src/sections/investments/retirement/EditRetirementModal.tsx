// Edit an existing EPF / NPS scheme: the same fields as the add form, with
// the scheme's current values pre-filled. Saving replaces the scheme's
// fields (validated by the store); the id, type and currency never change.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { FormIncomplete } from '../../../ui/FormIncomplete'
import type { StoreApi } from '../../../core/useStore'
import type { InvestmentFormValues } from '../types'
import {
  RetirementFields,
  missingRetirement,
  retirementPayload,
  formValuesFromInvestment,
} from './RetirementFields'
import type { RetirementInvestment } from './types'

interface Props {
  store: StoreApi
  inv: RetirementInvestment
  onClose: () => void
}

export const EditRetirementModal = ({ store, inv, onClose }: Props) => {
  const [values, setValues] = useState<InvestmentFormValues>(() =>
    formValuesFromInvestment(inv),
  )
  const [error, setError] = useState<string | null>(null)

  const update = (patch: Partial<InvestmentFormValues>) =>
    setValues((v) => ({ ...v, ...patch }))

  const bankAccounts = store.accounts.filter(
    (a) => a.accountType === 'savings',
  )

  // The single source of truth for the save gate.
  const missing = missingRetirement(values)

  const save = () => {
    try {
      store.updateRetirementInvestment(inv.id, retirementPayload(inv.type, values))
      store.notify('Changes saved')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update scheme.')
    }
  }

  return (
    <Modal open title={`Edit ${inv.name}`} onClose={onClose}>
      <div className="field">
        <label htmlFor="inv-name">Name *</label>
        <input
          id="inv-name"
          value={values.name}
          onChange={(e) => update({ name: e.target.value })}
        />
      </div>

      <RetirementFields
        kind={inv.type}
        values={values}
        update={update}
        bankAccounts={bankAccounts}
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
