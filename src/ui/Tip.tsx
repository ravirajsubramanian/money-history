// Dismissible contextual tip. Shown when relevant; dismissal is persisted so
// it never nags again.
import { ReactNode, useState } from 'react'

const keyFor = (id: string): string => `money-history.tip.${id}`

export const isTipDismissed = (id: string): boolean => {
  try {
    return localStorage.getItem(keyFor(id)) === '1'
  } catch {
    return true
  }
}

interface Props {
  id: string
  children: ReactNode
}

export const Tip = ({ id, children }: Props) => {
  const [dismissed, setDismissed] = useState(() => isTipDismissed(id))
  if (dismissed) return null
  const close = () => {
    try {
      localStorage.setItem(keyFor(id), '1')
    } catch {
      // storage unavailable; dismissal still applies for this session
    }
    setDismissed(true)
  }
  return (
    <div className="tip">
      <span className="tip-text">{children}</span>
      <button className="icon-btn" onClick={close} aria-label="Dismiss tip">
        ✕
      </button>
    </div>
  )
}
