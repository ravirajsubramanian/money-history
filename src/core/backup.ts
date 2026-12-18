// JSON export for backup (issue #42): serialises the store so the data can
// be kept outside the app and is not lost. Import is deliberately not
// supported — data is entered manually for now.
import type { Store, StoreApi } from './types'

export const BACKUP_VERSION = 1

// The backup document: a version marker and export timestamp alongside the
// raw store, so a future importer can tell the format apart.
export const buildBackupJSON = (store: Store): string =>
  JSON.stringify(
    {
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      store,
    },
    null,
    2,
  )

// Extract the backup-able data from the public store API. One typed site so
// a future section cannot be silently left out of the backup: adding a field
// to Store makes this helper fail to typecheck until it is copied here.
export const storeToBackupData = (store: StoreApi): Store => ({
  accounts: store.accounts,
  actions: store.actions,
  templates: store.templates,
  investments: store.investments,
  debts: store.debts,
  tax: store.tax,
  tools: store.tools,
  diary: store.diary,
})

// A dated filename, e.g. money-history-2026-01-15.json — the date prefix
// keeps successive exports ordered in the downloads folder. Uses the local
// calendar day, so an evening export is stamped with the day the user sees.
export const backupFileName = (date: Date = new Date()): string =>
  `money-history-${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}.json`

// Download the whole store as a JSON file. Export-only: there is no import.
export const downloadBackup = (store: Store): void => {
  const blob = new Blob([buildBackupJSON(store)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = backupFileName()
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}