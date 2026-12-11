// Unit tests for JSON backup import validation, focused on the credit-card
// bill rules: the amount-sign rule per action type (bills are negative, other
// actions positive) and the requirement that a bill targets a credit-card
// account. These mirror the rules the app enforces when recording a bill.
import { describe, it, expect } from 'vitest'
import { parseStoreJson } from './dataTransfer'

const bankAccount = (id: string) => ({
  id,
  name: id,
  bank: 'Bank',
  accountType: 'savings',
  currency: 'INR',
  openingBalance: 0,
})

const cardAccount = (id: string) => ({
  id,
  name: id,
  bank: 'Issuer',
  accountType: 'credit_card',
  currency: 'INR',
  openingBalance: 0,
})

const billAction = (over: Record<string, unknown> = {}) => ({
  id: 'a1',
  type: 'creditBill',
  date: '2024-01-05',
  amount: -2500,
  currency: 'INR',
  accountIdFrom: null,
  accountIdTo: 'card-1',
  sourceLabel: '',
  notes: '',
  status: 'manual',
  ...over,
})

const billTemplate = (over: Record<string, unknown> = {}) => ({
  id: 't1',
  type: 'creditBill',
  amount: -1200,
  currency: 'INR',
  accountIdFrom: null,
  accountIdTo: 'card-1',
  sourceLabel: '',
  notes: '',
  dayOfMonth: 5,
  status: 'active',
  lastRepeatDate: null,
  dismissedMonths: [],
  ...over,
})

const salaryAction = (amount: number) => ({
  id: 'a1',
  type: 'salary',
  date: '2024-01-01',
  amount,
  currency: 'INR',
  accountIdFrom: null,
  accountIdTo: 'bank-1',
  sourceLabel: 'Acme',
  notes: '',
  status: 'manual',
})

// A store with one savings account (bank-1) and one credit card (card-1).
const json = (
  parts: { accounts?: unknown[]; actions?: unknown[]; templates?: unknown[] } = {},
) =>
  JSON.stringify({
    accounts: [bankAccount('bank-1'), cardAccount('card-1')],
    actions: [],
    templates: [],
    ...parts,
  })

describe('parseStoreJson credit-bill rules', () => {
  it('accepts a negative bill targeting a credit card', () => {
    const result = parseStoreJson(json({ actions: [billAction()] }))
    expect(result.ok).toBe(true)
  })

  it('rejects a positive bill', () => {
    const result = parseStoreJson(
      json({ actions: [billAction({ amount: 2500 })] }),
    )
    expect(result.ok).toBe(false)
  })

  it('rejects a zero bill', () => {
    const result = parseStoreJson(json({ actions: [billAction({ amount: 0 })] }))
    expect(result.ok).toBe(false)
  })

  it('rejects a bill targeting a savings account', () => {
    const result = parseStoreJson(
      json({ actions: [billAction({ accountIdTo: 'bank-1' })] }),
    )
    expect(result.ok).toBe(false)
  })

  it('rejects a bill with a missing destination', () => {
    const result = parseStoreJson(
      json({ actions: [billAction({ accountIdTo: null })] }),
    )
    expect(result.ok).toBe(false)
  })

  it('rejects a bill template targeting a savings account', () => {
    const result = parseStoreJson(
      json({ templates: [billTemplate({ accountIdTo: 'bank-1' })] }),
    )
    expect(result.ok).toBe(false)
  })

  it('accepts a negative bill template on a credit card', () => {
    const result = parseStoreJson(json({ templates: [billTemplate()] }))
    expect(result.ok).toBe(true)
  })

  it('accepts a positive salary and rejects a negative one', () => {
    expect(parseStoreJson(json({ actions: [salaryAction(3000)] })).ok).toBe(true)
    expect(parseStoreJson(json({ actions: [salaryAction(-3000)] })).ok).toBe(
      false,
    )
  })
})