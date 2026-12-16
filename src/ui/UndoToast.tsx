// App-wide toasts for completed operations, stacked bottom-centre. Two
// independent kinds, each with its own 10-second window:
// - a delete undo (store.lastDeleted): restores the deleted record;
// - a completed-operation notice (store.notice): undo rolls the store back
//   to the snapshot taken before the operation and reopens the originating
//   form with its draft still filled in.
// A thin bar under each message counts the window down (CSS animation,
// restarted per toast via its key).
import { useEffect } from 'react'
import type { StoreApi } from '../core/useStore'
import type { DeletedRef, Notice } from '../core/types'

const UNDO_WINDOW_MS = 10_000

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
  advance_tax: 'Advance tax payment',
  transaction: 'Transaction',
}

const useUndoWindow = (active: boolean, dismiss: () => void) => {
  useEffect(() => {
    if (!active) return
    const timer = setTimeout(dismiss, UNDO_WINDOW_MS)
    return () => clearTimeout(timer)
  }, [active, dismiss])
}

const DeleteToast = ({
  store,
  deleted,
}: {
  store: StoreApi
  deleted: DeletedRef
}) => {
  useUndoWindow(!!deleted, store.clearDeleted)
  return (
    <div className="undo-toast" role="status">
      <div className="undo-toast-row">
        <span>{KIND_LABEL[deleted.kind] ?? 'Record'} deleted.</span>
        <button className="text-link primary" onClick={() => store.undoDelete()}>
          Undo
        </button>
        <button
          className="icon-btn"
          onClick={store.clearDeleted}
          aria-label="Dismiss"
        >
          ✕
        </button>
      </div>
      <div className="undo-countdown" aria-hidden="true" />
    </div>
  )
}

const NoticeToast = ({
  store,
  notice,
}: {
  store: StoreApi
  notice: Notice
}) => {
  useUndoWindow(!!notice, store.clearNotice)
  return (
    <div className="undo-toast" role="status">
      <div className="undo-toast-row">
        <span>{notice.message}</span>
        <button className="text-link primary" onClick={() => store.undoNotice()}>
          Undo
        </button>
        <button
          className="icon-btn"
          onClick={store.clearNotice}
          aria-label="Dismiss"
        >
          ✕
        </button>
      </div>
      <div className="undo-countdown" aria-hidden="true" />
    </div>
  )
}

export const UndoToast = ({ store }: { store: StoreApi }) => {
  const { lastDeleted, notice } = store
  if (!lastDeleted && !notice) return null
  return (
    <div className="undo-toasts">
      {/* Keys restart the countdown animation per toast. */}
      {lastDeleted && (
        <DeleteToast
          key={`del-${lastDeleted.kind}-${lastDeleted.item.id}`}
          store={store}
          deleted={lastDeleted}
        />
      )}
      {notice && <NoticeToast key={`notice-${notice.id}`} store={store} notice={notice} />}
    </div>
  )
}