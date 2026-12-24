import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
import { useReopen } from '../../core/reopen'
import { useRoutePath } from '../../core/routePath'
import {
  TemplateFields,
  emptyTemplateValues,
  toPayload,
  missingReasonsForTemplate,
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
  const routePath = useRoutePath()
  const missing = missingReasonsForTemplate(values)

  const openAdd = () => {
    setValues(emptyTemplateValues)
    setError(null)
    setOpen(true)
  }

  const save = () => {
    try {
      store.createTemplate(toPayload(values))
      setOpen(false)
      // Undo rolls the store back, reactivates this route and reopens the
      // form with the submitted draft restored; explicit opens stay fresh.
      store.notify('Template created', {
        path: routePath,
        form: 'template',
        draft: values,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create template.')
    }
  }

  // An undo reopen refills the fields with the submitted draft.
  useReopen(store, 'template', (draft) => {
    setValues(draft as TemplateFormValues)
    setError(null)
    setOpen(true)
  })

  return (
    <>
      <button className="btn ghost" onClick={openAdd}>
        + Recurring template
      </button>
      <Modal open={open} title="Create recurring template" onClose={() => setOpen(false)}>
        <p className="muted small">
          Most templates are not applied automatically — when a pending repeat
          appears you&apos;ll mark it paid manually. SIP and donation templates
          are the exception: they record themselves on the recurring day.
        </p>

        <TemplateFields
          values={values}
          onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
          accounts={store.accounts}
          actions={store.actions}
          investments={store.investments}
          debts={store.debts}
        />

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
            Create template
          </button>
        </div>
      </Modal>
    </>
  )
}