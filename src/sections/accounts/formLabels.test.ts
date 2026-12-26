// Unit tests for the Add Account form's category-aware copy: the savings
// column is a regression pin (existing selectors and tests rely on it),
// and the other categories differ on the name and bank fields.
import { describe, it, expect } from 'vitest'
import { ACCOUNT_FORM_COPY, accountFormCopy } from './formLabels'

describe('accountFormCopy', () => {
  it("pins the savings copy to the form's original strings", () => {
    expect(ACCOUNT_FORM_COPY.savings).toEqual({
      nameLabel: 'Account name *',
      namePlaceholder: 'e.g. HDFC Savings',
      bankLabel: 'Bank',
      bankPlaceholder: 'e.g. HDFC Bank',
      nameRequired: 'Account name is required.',
    })
  })

  it('gives credit cards card-flavoured labels and placeholders', () => {
    const cc = accountFormCopy('credit_card')
    expect(cc.nameLabel).toBe('Card name *')
    expect(cc.bankLabel).toBe('Issuer')
    expect(cc.nameRequired).toBe('Card name is required.')
    expect(cc.namePlaceholder).not.toBe(ACCOUNT_FORM_COPY.savings.namePlaceholder)
    expect(cc.bankPlaceholder).not.toBe(ACCOUNT_FORM_COPY.savings.bankPlaceholder)
  })

  it('gives brokers broker-flavoured labels and placeholders', () => {
    const broker = accountFormCopy('broker')
    expect(broker.nameLabel).toBe('Broker name *')
    expect(broker.bankLabel).toBe('Broker')
    expect(broker.nameRequired).toBe('Broker name is required.')
    expect(broker.namePlaceholder).not.toBe(ACCOUNT_FORM_COPY.savings.namePlaceholder)
  })

  it('differs across categories on the name and bank fields', () => {
    const kinds = ['savings', 'credit_card', 'broker'] as const
    const names = new Set(kinds.map((k) => ACCOUNT_FORM_COPY[k].nameLabel))
    const banks = new Set(kinds.map((k) => ACCOUNT_FORM_COPY[k].bankLabel))
    expect(names.size).toBe(3)
    expect(banks.size).toBe(3)
  })
})