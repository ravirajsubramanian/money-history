import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
import {
  TemplateFields,
  valuesFromTemplate,
  toPayload,
  missingReasonsForTemplate,
  type TemplateFormValues,
} from './TemplateFields'
import { templateName } from '../../shared/labels'
import type { Account } from '../accounts/types'
import type { Action } from '../cash-flow/types'
import type { Investment } from '../investments/types'
import type { Debt } from '../debts/types'
import type { AddTemplatePayload, CashFlowTemplate } from './types'

interface Props {
  template: CashFlowTemplate
  accounts: Account[]
  // Past actions, so the payee field can autocomplete from names used before.
  actions?: Action[]
  // Mutual-fund holdings a SIP template can invest in.
  investments?: Investment[]
  // Tracked debts a loan-repayment template can repay.
  debts?: Debt[]
  onClose: () => void
  onSave: (payload: AddTemplatePayload) => void
}

// Modal for editing an existing recurring template. Saving replaces the
// template's fields, so every future pending repeat uses the new values.
export const EditTemplateModal = ({ template, accounts, actions = [], investments = [], debts = [], onClose, onSave }: Props) => {
  const [values, setValues] = useState<TemplateFormValues>(() =>
    valuesFromTemplate(template),
  )
  const [error, setError] = useState<string | null>(null)
  const missing = missingReasonsForTemplate(values)

  const save = () => {
    try {
      onSave(toPayload(values))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update template.')
    }
  }

  return (
    <Modal open title={`Edit template – ${templateName(template, accounts)}`} onClose={onClose}>
      <p className="muted small">
        Changes apply to all future recurring payments. Months already marked paid are
        unaffected.
      </p>

      <TemplateFields
        values={values}
        onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
        accounts={accounts}
        actions={actions}
        investments={investments}
        debts={debts}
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