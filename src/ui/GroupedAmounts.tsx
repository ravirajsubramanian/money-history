import { formatCurrency } from '../shared/format'

interface Props {
  // One [currency, amount] pair per currency (the shape summaryTotals returns).
  groups: [currency: string, amount: number][]
}

// Renders a per-currency total (from summaryTotals) as one formatted amount
// per currency, so mixed-currency totals are never combined or relabelled.
// An empty group set renders a single zero in the default currency.
export const GroupedAmounts = ({ groups }: Props) => (
  <>
    {groups.length === 0 ? (
      formatCurrency(0)
    ) : (
      groups.map(([cur, amt]) => (
        <span key={cur}>
          {formatCurrency(amt, cur)}{' '}
        </span>
      ))
    )}
  </>
)