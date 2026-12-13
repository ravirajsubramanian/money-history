// Toast offering to undo the last destructive operation (delete of an action,
// account, template, or a dismissed pending payment). Auto-dismisses after a
// few seconds. Rendered app-wide from App.tsx.
import { useEffect } from 'react'
import type { StoreApi } from '../core/useStore'

const KIND_LABEL: Record<string, string> = {
  action: 'Action',
  account: 'Account',
  template: 'Recurring template',
  repeat: 'Pending payment',
  investment: 'Investment',
  bond_transaction: 'Bond transaction',
  rd_deposit: 'Recurring deposit instalment',
  gold_item: 'Gold item',
  debt: 'Debt',
  snapshot: 'Snapshot',
  advance_tax: 'Advance tax payment',
}

export const UndoToast = ({ store }: { store: StoreApi }) => {
  const { lastDeleted } = store

  useEffect(() => {
    if (!lastDeleted) return
    const timer = setTimeout(() => store.clearDeleted(), 6000)
    return () => clearTimeout(timer)
  }, [lastDeleted, store])

  if (!lastDeleted) return null

  return (
    <div className="undo-toast" role="status">
      <span>{KIND_LABEL[lastDeleted.kind]} deleted.</span>
      <button className="text-link primary" onClick={() => store.undoDelete()}>
        Undo
      </button>
      <button
        className="icon-btn"
        onClick={() => store.clearDeleted()}
        aria-label="Dismiss"
      >
        ✕
      </button>
    </div>
  )
}
