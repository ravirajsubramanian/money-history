// JSON export for backup (issue #42): serialises the store so the data can
// be kept outside the app and is not lost. Import is deliberately not
// supported — data is entered manually for now.
import type { Store } from './types'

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

// A dated filename, e.g. money-history-2026-01-15.json — the date prefix
// keeps successive exports ordered in the downloads folder.
export const backupFileName = (date: Date = new Date()): string =>
  `money-history-${date.toISOString().slice(0, 10)}.json`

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