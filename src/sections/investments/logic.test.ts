// Unit tests for the cross-kind investments logic.
import { describe, it, expect } from 'vitest'
import {
  removeInvestment,
  renameInvestment,
  restoreInvestment,
  validateRenameInvestment,
} from './logic'
import { createEmptyStore } from '../../core/storage'
import { ValidationError } from '../../shared/errors'
import type { Investment } from './types'
import type { Store } from '../../core/types'

const goldHolding = (over: Partial<Investment & { type: 'gold' }> = {}): Investment =>
  ({
    id: 'gold-1',
    type: 'gold',
    name: 'Family Gold',
    currency: 'INR',
    items: [],
    ...over,
  }) as Investment

const storeWith = (investments: Investment[]): Store => ({
  ...createEmptyStore(),
  investments,
})

describe('renameInvestment', () => {
  it('renames an investment in place and trims the name', () => {
    const store = storeWith([goldHolding()])
    validateRenameInvestment(store, 'gold-1', '  Padded  ')
    const updated = renameInvestment(store, 'gold-1', '  Padded  ')
    expect(updated).toHaveLength(1)
    expect(updated[0].name).toBe('Padded')
    expect(updated[0].id).toBe('gold-1')
    expect(updated[0].type).toBe('gold')
  })

  it('validates an empty name', () => {
    const store = storeWith([goldHolding()])
    expect(() => validateRenameInvestment(store, 'gold-1', '   ')).toThrow(
      ValidationError,
    )
  })

  it('validates that the investment exists', () => {
    const store = storeWith([goldHolding()])
    expect(() =>
      validateRenameInvestment(store, 'nope', 'Whatever'),
    ).toThrow(ValidationError)
  })
})

describe('removeInvestment / restoreInvestment (round trip)', () => {
  it('keeps remove and restore complementary', () => {
    const inv = goldHolding()
    const store = storeWith([inv])
    const removed = removeInvestment(store, inv.id)
    expect(removed).toEqual([])
    expect(restoreInvestment({ ...store, investments: removed }, inv)).toEqual([
      inv,
    ])
  })
})
