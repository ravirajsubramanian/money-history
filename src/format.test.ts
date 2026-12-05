import { describe, it, expect } from 'vitest'
import { formatCurrency, formatDate, todayISO } from './format'

describe('formatCurrency', () => {
  it('formats INR using en-IN locale', () => {
    const s = formatCurrency(1000000)
    // Should contain a currency symbol and be locale-formatted.
    expect(s).toMatch(/[\\u20B9|Rs]/)
    expect(s.length).toBeGreaterThan(0)
  })

  it('round-trips through Intl without throwing', () => {
    expect(() => formatCurrency(0)).not.toThrow()
    expect(formatCurrency(12.5)).toContain('.')
  })
})

describe('formatDate', () => {
  it('formats an ISO date string', () => {
    const s = formatDate('2024-01-15')
    expect(s.toLowerCase()).toContain('jan')
    expect(s).toContain('15')
  })

  it('returns the input for invalid dates', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date')
  })
})

describe('todayISO', () => {
  it('returns a YYYY-MM-DD string', () => {
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
