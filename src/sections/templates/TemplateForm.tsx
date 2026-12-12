import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import {
  TemplateFields,
  emptyTemplateValues,
  toPayload,
  canSaveTemplate,
  type TemplateFormValues,
} from './TemplateFields'
import { StoreApi } from '../../core/useStore'

interface Props {
  store: StoreApi
}

// Trigger button + modal for creating a new recurring template.
export const TemplateForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState<TemplateFormValues>(emptyTemplateValues)
  const [error, setError] = useState<string | null>(null)

  const openAdd = () => {
    setValues(emptyTemplateValues)
    setError(null)
    setOpen(true)
  }

  const save = () => {
    try {
      store.createTemplate(toPayload(values))
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create template.')
    }
  }

  return (
    <>
      <button className="btn ghost" onClick={openAdd}>
        + Recurring template
      </button>
      <Modal open={open} title="Create recurring template" onClose={() => setOpen(false)}>
        <p className="muted small">
          Templates are not applied automatically. When a pending repeat appears you'll mark it
          paid manually.
        </p>

        <TemplateFields
          values={values}
          onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
          accounts={store.accounts}
          actions={store.actions}
        />

        {error && <div className="error-banner">{error}</div>}

        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={save}
            disabled={!canSaveTemplate(values)}
          >
            Create template
          </button>
        </div>
      </Modal>
    </>
  )
}