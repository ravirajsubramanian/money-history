import type { ReactNode } from 'react'

interface Props {
  label: string
  value: ReactNode
  sub?: ReactNode
  // The hero stat of a row (bigger value, accent-tinted border).
  primary?: boolean
}

// A single summary tile used on the Dashboard and Investments & Debts pages.
export const StatCard = ({ label, value, sub, primary }: Props) => (
  <div className={`stat-card${primary ? ' primary' : ''}`}>
    <div className="stat-label">{label}</div>
    <div className="stat-value">{value}</div>
    {sub && <div className="stat-sub">{sub}</div>}
  </div>
)
