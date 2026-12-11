import { useState } from 'react'
import { Modal } from './Modal'
import {
  TemplateFields,
  valuesFromTemplate,
  toPayload,
  hasValidAmount,
  type TemplateFormValues,
} from './TemplateFields'
import { pendingLabel } from './labels'
import type { Account, AddTemplatePayload, CashFlowTemplate } from '../types'

interface Props {
  template: CashFlowTemplate
  accounts: Account[]
  onClose: () => void
  onSave: (payload: AddTemplatePayload) => void
}

// A template's human-readable name: its salary source, payment payee, or
// a generic fallback for anything else.
const templateName = (t: CashFlowTemplate): string =>
  t.sourceLabel || pendingLabel(t, []) || 'Template'

// Modal for editing an existing recurring template. Saving replaces the
// template's fields, so every future pending repeat uses the new values.
export const EditTemplateModal = ({ template, accounts, onClose, onSave }: Props) => {
  const [values, setValues] = useState<TemplateFormValues>(() =>
    valuesFromTemplate(template),
  )
  const [error, setError] = useState<string | null>(null)

  const save = () => {
    try {
      onSave(toPayload(values))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update template.')
    }
  }

  return (
    <Modal open title={`Edit template – ${templateName(template)}`} onClose={onClose}>
      <p className="muted small">
        Changes apply to all future recurring payments. Months already marked paid are
        unaffected.
      </p>

      <TemplateFields
        values={values}
        onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
        accounts={accounts}
      />

      {error && <div className="error-banner">{error}</div>}

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={save}
          disabled={!hasValidAmount(values)}
        >
          Save changes
        </button>
      </div>
    </Modal>
  )
}