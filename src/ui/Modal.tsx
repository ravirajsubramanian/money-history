import { ReactNode, useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'

interface ModalProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}

const FOCUSABLE =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

export const Modal = ({ open, title, onClose, children }: ModalProps) => {
  const modalRef = useRef<HTMLDivElement>(null)
  const titleId = useId()

  // Move focus into the dialog when it opens; restore it when it closes.
  useEffect(() => {
    if (!open) return
    // Capture the element that had focus when the dialog content mounted, so
    // we can return focus there when the dialog closes.
    const previouslyFocused = document.activeElement as HTMLElement | null
    const initial =
      modalRef.current?.querySelector<HTMLElement>('input, select') ??
      modalRef.current?.querySelector<HTMLElement>(FOCUSABLE)
    initial?.focus()
    return () => {
      // Restore focus to the opening control if it is still connected; if it
      // was removed from the DOM (e.g. a delete button that unmounted), fall
      // back to a stable control so focus is never stranded on <body>.
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus()
        return
      }
      const undo = document.querySelector<HTMLElement>(
        '.undo-toast .text-link.primary',
      )
      if (undo?.isConnected) {
        undo.focus()
        return
      }
      const appMain = document.querySelector<HTMLElement>('.app-main')
      if (appMain) {
        // Move focus to a stable page control rather than leaving it on body.
        appMain.setAttribute('tabindex', '-1')
        appMain.focus()
        appMain.removeAttribute('tabindex')
      }
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const focusables = (): HTMLElement[] =>
      Array.from(
        modalRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
      ).filter((el) => !el.hasAttribute('disabled'))

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      if (e.key !== 'Tab') return
      const els = focusables()
      if (els.length === 0) return
      const first = els[0]
      const last = els[els.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={modalRef}
      >
        <div className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}