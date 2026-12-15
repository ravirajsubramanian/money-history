// Unit tests for the cash-flow month summary tiles.
import { describe, it, expect } from 'vitest'
import { monthSummary } from './logic'
import type { Action } from './types'

const salary = (id: string, amount: number, date: string): Action => ({
  id,
  type: 'salary',
  date,
  amount,
  currency: 'INR',
  accountIdFrom: null,
  accountIdTo: 'a1',
  sourceLabel: 'Salary',
  notes: '',
  status: 'manual',
})

describe('monthSummary', () => {
  it('sums income and outflows for the given calendar month only', () => {
    const actions = [
      salary('s1', 100_000, '2026-12-01'),
      {
        ...salary('s2', 50_000, '2026-12-05'),
        type: 'transfer' as const,
        accountIdFrom: 'a1',
        accountIdTo: 'a2',
      },
      { ...salary('s3', 90_000, '2026-11-30') },
    ]
    const m = monthSummary(actions, '2026-12')
    expect(m.income).toBe(100_000)
    expect(m.outflow).toBe(50_000)
    expect(m.net).toBe(50_000)
  })

  it('reports a zero summary for an idle month', () => {
    expect(
      monthSummary([salary('s1', 1_000, '2026-01-15')], '2026-12'),
    ).toEqual({ income: 0, outflow: 0, net: 0 })
  })
})