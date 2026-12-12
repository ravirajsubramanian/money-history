import { describe, it, expect } from 'vitest'
import { formatCurrency, formatDate, formatUnits, todayISO } from './format'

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

describe('formatUnits', () => {
  it('keeps genuine small values visible', () => {
    expect(formatUnits(0.00004)).toBe('0.00004')
  })

  it('trims floating-point artifacts without trailing zeros', () => {
    expect(formatUnits(0.30000000000000004)).toBe('0.3')
    expect(formatUnits(123.45678900000001)).toBe('123.456789')
    expect(formatUnits(10)).toBe('10')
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
