// Dashboard backup widget: downloads all entered data as a JSON file so it
// can be kept outside the app (issue #42). Export-only — import is not
// supported; data is re-entered manually for now.
import type { StoreApi } from '../../core/types'
import { downloadBackup, storeToBackupData } from '../../core/backup'

interface Props {
  store: StoreApi
}

export const BackupPanel = ({ store }: Props) => {
  const onExport = () => {
    downloadBackup(storeToBackupData(store))
  }

  return (
    <section className="widget" aria-label="Backup">
      <div className="widget-row">
        <h2 className="widget-title">Backup</h2>
        <button
          className="btn"
          onClick={onExport}
          aria-label="Export data as JSON"
        >
          Export JSON
        </button>
      </div>
      <p className="muted small">
        Downloads all your data as a JSON file so it is not lost. Import is
        not supported — data is re-entered manually for now.
      </p>
    </section>
  )
}