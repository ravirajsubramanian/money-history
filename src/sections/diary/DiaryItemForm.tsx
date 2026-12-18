// The add / edit modal of a diary item (issue #59). Adding opens with a
// category choice — one button per template — and then shows the form for
// the chosen category: the template's suggested fields, any custom field
// rows the user adds, notes and an optional reminder. Editing skips the
// picker and offers the category as a select, so an item can move between
// groups. The undo-reopen has two consumers of the same request id: this
// form refills itself in place when an undo arrives while it is open, and
// the page (whose effect runs only after this form's, and finds the
// request already consumed when the form is mounted) reopens the form
// with the submitted draft when it is closed.
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import type { StoreApi } from '../../core/useStore'
import { useReopen } from '../../core/reopen'
import { useRoutePath } from '../../core/routePath'
import type { AddDiaryItemPayload, DiaryCategoryKey, DiaryItem } from './types'
import {
  DIARY_CATEGORY_TEMPLATES,
  diaryCategoryTemplate,
  mergeCustomRows,
  repartitionCategoryFields,
} from './logic'

interface Props {
  store: StoreApi
  // The item being edited; null adds a new item.
  item: DiaryItem | null
  // The draft an undo handed to the form layer; the form refills from it.
  seed: DiaryDraft | null
  onClose: () => void
}

// One user-added field row while editing: both the label and the value
// are free text; a row with a label but no value is dropped on save.
export interface DiaryCustomField {
  label: string
  value: string
}

// The form as the user types it, and the submitted draft an undo refills.
// `category` is null while the add flow is still on the category picker.
export interface DiaryFormState {
  category: DiaryCategoryKey | null
  title: string
  // Suggested-field values, keyed by the template's labels.
  fields: Record<string, string>
  // The user's custom field rows, in the order they were added.
  customFields: DiaryCustomField[]
  notes: string
  // The reminder as the user types it; an empty date means no reminder.
  reminderDate: string
  reminderTime: string
  reminderLabel: string
}

// The submitted draft, held by the store so an undo can refill the form
// (including which step it was on) even after a route change unmounted
// this component.
export interface DiaryDraft extends DiaryFormState {
  // The id of the item being edited, or null for an add.
  editingId: string | null
}

// The form state of an item being edited: the suggested fields keep their
// values and the item's extra entries become custom field rows.
export const formFromItem = (item: DiaryItem): DiaryFormState => {
  const suggested = diaryCategoryTemplate(item.category).fields
  return {
    category: item.category,
    title: item.title,
    fields: Object.fromEntries(
      suggested.map((label) => [label, item.fields[label] ?? '']),
    ),
    customFields: Object.entries(item.fields)
      .filter(([label]) => !suggested.includes(label))
      .map(([label, value]) => ({ label, value })),
    notes: item.notes,
    reminderDate: item.reminder?.date ?? '',
    reminderTime: item.reminder?.time ?? '',
    reminderLabel: item.reminder?.label ?? '',
  }
}

// The blank form of a category: no values, no custom rows, no reminder.
const formForCategory = (category: DiaryCategoryKey): DiaryFormState => ({
  category,
  title: '',
  fields: Object.fromEntries(
    diaryCategoryTemplate(category).fields.map((label) => [label, '']),
  ),
  customFields: [],
  notes: '',
  reminderDate: '',
  reminderTime: '',
  reminderLabel: '',
})

// The form state an undo-reopened draft refills the form with.
const formFromDraft = (draft: DiaryDraft): DiaryFormState => ({
  category: draft.category,
  title: draft.title,
  fields: draft.fields ?? {},
  customFields: draft.customFields ?? [],
  notes: draft.notes ?? '',
  reminderDate: draft.reminderDate ?? '',
  reminderTime: draft.reminderTime ?? '',
  reminderLabel: draft.reminderLabel ?? '',
})

// The add flow starts on the picker step: a form with no category yet.
const blankAddForm = (): DiaryFormState => ({
  category: null,
  title: '',
  fields: {},
  customFields: [],
  notes: '',
  reminderDate: '',
  reminderTime: '',
  reminderLabel: '',
})

// The payload the store validates and saves. The caller guards on a
// category being chosen; the 'others' fallback keeps the payload total.
// The custom rows are validated against the suggested inputs first —
// conflicting values under one label are refused — then merged (see
// mergeCustomRows).
export const payloadFromForm = (
  form: DiaryFormState,
): AddDiaryItemPayload => {
  const fields = mergeCustomRows(form.fields, form.customFields)
  return {
    category: form.category ?? 'others',
    title: form.title,
    fields,
    notes: form.notes,
    reminder:
      form.reminderDate === ''
        ? null
        : {
            date: form.reminderDate,
            time: form.reminderTime,
            label: form.reminderLabel,
          },
  }
}

export const DiaryItemForm = ({ store, item, seed, onClose }: Props) => {
  const routePath = useRoutePath()
  // The editing identity is component state so an undo-restored draft can
  // clear it: an add draft must never modify the item this form was
  // previously opened on. An edit draft carries its item's id back.
  const [editingId, setEditingId] = useState<string | null>(
    () =>
      item?.id ??
      (typeof seed?.editingId === 'string' ? seed.editingId : null),
  )
  const [form, setForm] = useState<DiaryFormState>(() =>
    seed ? formFromDraft(seed) : item ? formFromItem(item) : blankAddForm(),
  )
  const [error, setError] = useState<string | null>(null)

  // An undo that arrives while this form is open refills it in place with
  // the submitted draft (including which step it was on). The page's own
  // reopen consumer runs after this effect and finds the request already
  // consumed, so a closed form is the only path that reopens it.
  useReopen(store, 'diary-item-form', (draft) => {
    if (typeof draft === 'object' && draft !== null && 'title' in draft) {
      const restored = draft as DiaryDraft
      setForm(formFromDraft(restored))
      setEditingId(
        typeof restored.editingId === 'string' ? restored.editingId : null,
      )
      setError(null)
    }
  })

  const update = (patch: Partial<DiaryFormState>) =>
    setForm((prev) => ({ ...prev, ...patch }))

  const save = () => {
    if (!form.category) return
    try {
      const payload = payloadFromForm(form)
      if (editingId) {
        store.updateDiaryItem(editingId, payload)
        store.notify('Diary item updated')
      } else {
        store.addDiaryItem(payload)
        // The submitted draft rides along so undo refills the form.
        store.notify('Diary item added', {
          path: routePath,
          form: 'diary-item-form',
          draft: { ...form, editingId: null },
        })
      }
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the item.')
    }
  }

  // The picker step of the add flow: one button per template category.
  if (!form.category) {
    return (
      <Modal open title="Add diary item" onClose={onClose}>
        <p className="muted small">
          Choose what kind of information to keep — the form comes with the
          fields usually gathered for it, and you can add your own.
        </p>
        <div className="diary-category-grid" role="group" aria-label="Category">
          {DIARY_CATEGORY_TEMPLATES.map((template) => (
            <button
              key={template.key}
              className="btn ghost diary-category-btn"
              onClick={() => update(formForCategory(template.key))}
            >
              {template.label}
            </button>
          ))}
        </div>
      </Modal>
    )
  }

  const suggested = diaryCategoryTemplate(form.category).fields

  return (
    <Modal
      open
      title={editingId ? 'Edit diary item' : 'Add diary item'}
      onClose={onClose}
    >
      <div className="field">
        <label htmlFor="diary-title">Title *</label>
        <input
          id="diary-title"
          type="text"
          value={form.title}
          onChange={(e) => update({ title: e.target.value })}
        />
      </div>

      {editingId && (
        <div className="field">
          <label htmlFor="diary-category">Category</label>
          <select
            id="diary-category"
            value={form.category}
            onChange={(e) => {
              // Moving between categories repartitions both halves of
              // the form: the new template's suggested fields are seeded
              // from any entered value under those labels, and every
              // value the new template does not suggest — an old
              // suggested field or a custom row — becomes an editable
              // custom row, so nothing typed is dropped and everything
              // stays editable immediately.
              const category = e.target.value as DiaryCategoryKey
              const repartitioned = repartitionCategoryFields(
                form.fields,
                form.customFields,
                category,
              )
              update({ category, ...repartitioned })
              setError(null)
            }}
          >
            {DIARY_CATEGORY_TEMPLATES.map((template) => (
              <option key={template.key} value={template.key}>
                {template.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {!editingId && (
        <p className="muted small diary-category-note">
          Category: {diaryCategoryTemplate(form.category).label}
        </p>
      )}

      {suggested.length > 0 && (
        <fieldset className="diary-fields-fieldset">
          <legend>Details</legend>
          {suggested.map((label) => (
            <div className="field" key={label}>
              <label htmlFor={`diary-field-${label}`}>{label}</label>
              <input
                id={`diary-field-${label}`}
                type="text"
                value={form.fields[label] ?? ''}
                onChange={(e) =>
                  update({
                    fields: { ...form.fields, [label]: e.target.value },
                  })
                }
              />
            </div>
          ))}
        </fieldset>
      )}

      <fieldset className="diary-fields-fieldset">
        <legend>More details (optional)</legend>
        {form.customFields.length === 0 && (
          <p className="muted small">
            Add any field the template does not cover.
          </p>
        )}
        {form.customFields.map((row, i) => (
          <div className="diary-custom-row" key={i}>
            <div className="field">
              <label htmlFor={`diary-custom-label-${i}`}>Field name</label>
              <input
                id={`diary-custom-label-${i}`}
                type="text"
                value={row.label}
                onChange={(e) =>
                  update({
                    customFields: form.customFields.map((r, j) =>
                      j === i ? { ...r, label: e.target.value } : r,
                    ),
                  })
                }
              />
            </div>
            <div className="field">
              <label htmlFor={`diary-custom-value-${i}`}>Value</label>
              <input
                id={`diary-custom-value-${i}`}
                type="text"
                value={row.value}
                onChange={(e) =>
                  update({
                    customFields: form.customFields.map((r, j) =>
                      j === i ? { ...r, value: e.target.value } : r,
                    ),
                  })
                }
              />
            </div>
            <button
              type="button"
              className="text-link danger"
              aria-label={`Remove field row ${i + 1}`}
              onClick={() =>
                update({
                  customFields: form.customFields.filter((_, j) => j !== i),
                })
              }
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn ghost"
          onClick={() =>
            update({
              customFields: [...form.customFields, { label: '', value: '' }],
            })
          }
        >
          + Add field
        </button>
      </fieldset>

      <div className="field">
        <label htmlFor="diary-notes">Notes</label>
        <textarea
          id="diary-notes"
          value={form.notes}
          rows={3}
          onChange={(e) => update({ notes: e.target.value })}
        />
      </div>

      <fieldset className="diary-fields-fieldset">
        <legend>Reminder (optional)</legend>
        <p className="muted small">
          A renewal, a maturity or any custom action — shown on the dashboard
          as the date nears and notified by the browser on the day.
        </p>
        <div className="field">
          <label htmlFor="diary-reminder-date">Reminder due date</label>
          <input
            id="diary-reminder-date"
            type="date"
            value={form.reminderDate}
            onChange={(e) => update({ reminderDate: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="diary-reminder-time">Reminder time</label>
          <input
            id="diary-reminder-time"
            type="time"
            value={form.reminderTime}
            onChange={(e) => update({ reminderTime: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="diary-reminder-label">Reminder for</label>
          <input
            id="diary-reminder-label"
            type="text"
            value={form.reminderLabel}
            placeholder="e.g. Renewal premium"
            onChange={(e) => update({ reminderLabel: e.target.value })}
          />
        </div>
      </fieldset>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" onClick={save}>
          {editingId ? 'Save item' : 'Add item'}
        </button>
      </div>
    </Modal>
  )
}