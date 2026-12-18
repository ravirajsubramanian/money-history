// App-wide toasts for completed operations, stacked bottom-centre. Two
// independent kinds, each with its own 10-second window:
// - a delete undo (store.lastDeleted): restores the deleted record;
// - completed-operation notices (store.notices): undo rolls the store back
//   to the snapshot pinned when the notice was shown, reactivates the
//   originating route, and reopens its form with the draft still filled in.
//   Several notices can stack, each keeping its own undo for its window.
// A thin bar under each message counts the window down (CSS animation,
// restarted per toast via its key).
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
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
  diary_item: 'Diary item',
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
  onUndo,
}: {
  store: StoreApi
  notice: Notice
  onUndo: () => void
}) => {
  useUndoWindow(!!notice, () => store.clearNotice(notice.id))
  return (
    <div className="undo-toast" role="status">
      <div className="undo-toast-row">
        <span>{notice.message}</span>
        <button className="text-link primary" onClick={onUndo}>
          Undo
        </button>
        <button
          className="icon-btn"
          onClick={() => store.clearNotice(notice.id)}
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
  const navigate = useNavigate()
  const location = useLocation()
  const { lastDeleted, notices } = store
  if (!lastDeleted && notices.length === 0) return null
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
      {notices.map((notice) => (
        <NoticeToast
          key={`notice-${notice.id}`}
          store={store}
          notice={notice}
          onUndo={() => {
            const req = store.undoNotice(notice.id)
            // Activate the originating route before its form reopens, so a
            // draft survives a route change made inside the window.
            if (req && req.path && location.pathname !== req.path) {
              navigate(req.path)
            }
          }}
        />
      ))}
    </div>
  )
}