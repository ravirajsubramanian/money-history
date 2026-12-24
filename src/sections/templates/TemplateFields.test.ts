import { describe, it, expect } from 'vitest'
import {
  missingReasonsForTemplate,
  canSaveTemplate,
  emptyTemplateValues,
} from './TemplateFields'

describe('missingReasonsForTemplate — recurring day of month', () => {
  const base = { ...emptyTemplateValues, amount: '5000' }

  it('accepts a whole day within 1..31', () => {
    expect(
      missingReasonsForTemplate({ ...base, dayOfMonth: '1' }),
    ).toEqual([])
    expect(
      missingReasonsForTemplate({ ...base, dayOfMonth: '31' }),
    ).toEqual([])
    expect(canSaveTemplate({ ...base, dayOfMonth: '15' })).toBe(true)
  })

  it('asks for the day when it is blank, fractional or out of range', () => {
    for (const day of ['', ' ', '0', '32', '1.5', '-3', 'abc']) {
      const reasons = missingReasonsForTemplate({ ...base, dayOfMonth: day })
      expect(reasons).toContain(
        'Enter the recurring day of month as a whole number from 1 to 31.',
      )
      expect(canSaveTemplate({ ...base, dayOfMonth: day })).toBe(false)
    }
  })
})