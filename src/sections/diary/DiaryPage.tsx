// Diary page (issue #59): the financial information worth keeping at
// hand, grouped under the template categories. Each item card shows its
// gathered details, notes and reminder; every item is editable and
// deletable (deletes confirm first and keep their undo record). The page
// is a records page like the others — the diary stores information, it
// never computes with it, so nothing here is derived or aggregated.
import { useState } from 'react'
import type { StoreApi } from '../../core/useStore'
import { useReopen } from '../../core/reopen'
import { Modal } from '../../ui/Modal'
import { formatDate } from '../../shared/format'
import type { DiaryCategoryKey, DiaryItem } from './types'
import { DIARY_CATEGORY_TEMPLATES } from './logic'
import { DiaryItemForm } from './DiaryItemForm'
import type { DiaryDraft } from './DiaryItemForm'

interface Props {
  store: StoreApi
}

// The reminder line of an item card: what it is for and when, with the
// time when one was set. Overdue reminders are not labelled here — the
// dashboard's heads-up carries the overdue marking.
const reminderText = (item: DiaryItem): string => {
  if (!item.reminder) return ''
  const when = item.reminder.time
    ? `${formatDate(item.reminder.date)} at ${item.reminder.time}`
    : formatDate(item.reminder.date)
  return `${item.reminder.label} · ${when}`
}

export const DiaryPage = ({ store }: Props) => {
  const items = store.diary.items
  // The form modal: null closed, otherwise the item being edited (null
  // adds a new one). The form component remounts per open, so its state
  // always starts fresh (or from the item).
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<DiaryItem | null>(null)
  const [deleting, setDeleting] = useState<DiaryItem | null>(null)
  // The draft an undo hands to the form layer: the reopened form refills
  // from it (including the picker step), so a corrected submission is one
  // click away even after a route change unmounted this page.
  const [seed, setSeed] = useState<DiaryDraft | null>(null)

  useReopen(store, 'diary-item-form', (draft) => {
    if (typeof draft === 'object' && draft !== null && 'title' in draft) {
      setEditing(null)
      setSeed(draft as DiaryDraft)
      setFormOpen(true)
    }
  })

  const openAdd = () => {
    setEditing(null)
    setSeed(null)
    setFormOpen(true)
  }

  const openEdit = (item: DiaryItem) => {
    setEditing(item)
    setSeed(null)
    setFormOpen(true)
  }

  const confirmDelete = () => {
    if (!deleting) return
    // The delete toast (with its dedicated undo) is the confirmation —
    // like the debts section, a delete adds no separate notice.
    store.removeDiaryItem(deleting.id)
    setDeleting(null)
  }

  // The categories that hold at least one item, in template order. An
  // empty diary shows the empty state instead of nine empty groups.
  const groups = DIARY_CATEGORY_TEMPLATES.map((template) => ({
    template,
    items: items.filter(
      (item) => item.category === (template.key as DiaryCategoryKey),
    ),
  })).filter((group) => group.items.length > 0)

  return (
    <div className="page">
      <div className="page-head">
        <h1>Diary</h1>
      </div>
      <p className="muted">
        Financial information worth keeping at hand — account details,
        policy papers, document references — grouped under templates, with
        optional reminders for renewals and maturities.
      </p>

      <section className="widget" aria-label="Diary">
        <div className="widget-row">
          <h2 className="widget-title">Your diary</h2>
          <button className="btn primary" onClick={openAdd}>
            + Add diary item
          </button>
        </div>

        {items.length === 0 ? (
          <p className="empty">
            Nothing in the diary yet. Add your first entry — bank account
            details, an insurance policy, subscription or anything else
            worth keeping.
          </p>
        ) : (
          groups.map(({ template, items: groupItems }) => (
            <div key={template.key} className="diary-group">
              <h3 className="diary-group-title">
                {template.label}{' '}
                <span className="muted small">
                  ({groupItems.length})
                </span>
              </h3>
              <ul className="account-list">
                {groupItems.map((item) => (
                  <li key={item.id} className="account-item">
                    <div className="diary-item-main">
                      <div className="account-item-name">{item.title}</div>
                      {item.reminder && (
                        <div className="muted small diary-reminder">
                          ⏰ {reminderText(item)}
                        </div>
                      )}
                      {Object.keys(item.fields).length > 0 && (
                        <dl className="diary-fields">
                          {Object.entries(item.fields).map(([label, value]) => (
                            <div key={label} className="diary-field">
                              <dt>{label}</dt>
                              <dd>{value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                      {item.notes !== '' && (
                        <p className="muted small diary-notes">{item.notes}</p>
                      )}
                    </div>
                    <div className="account-item-actions">
                      <button
                        className="text-link"
                        aria-label={`Edit ${item.title}`}
                        onClick={() => openEdit(item)}
                      >
                        Edit
                      </button>{' '}
                      <button
                        className="text-link danger"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => setDeleting(item)}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      {formOpen && (
        <DiaryItemForm
          store={store}
          item={editing}
          seed={seed}
          onClose={() => setFormOpen(false)}
        />
      )}

      {deleting && (
        <Modal
          open
          title={`Delete "${deleting.title}"?`}
          onClose={() => setDeleting(null)}
        >
          <p>
            The diary item and its details will be removed. You can undo
            this for 10 seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeleting(null)}
            >
              Cancel
            </button>
            <button className="btn primary" onClick={confirmDelete}>
              Delete item
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}