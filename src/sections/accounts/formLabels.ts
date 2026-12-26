// Category-aware copy for the Add Account form: the field labels,
// placeholders and the required-reason text vary with the account kind.
// Section-local (like src/sections/investments/labels.ts) — exactly one
// consumer (AccountForm). The savings column is byte-identical to the form's
// original copy, so existing selectors and tests on the default kind are
// untouched.
import type { AccountType } from './types'

export interface AccountFormCopy {
  nameLabel: string
  namePlaceholder: string
  bankLabel: string
  bankPlaceholder: string
  // The gating reason for the required name field (FormIncomplete hint and
  // the save() error path), naming the field as this category labels it.
  nameRequired: string
}

export const ACCOUNT_FORM_COPY: Record<AccountType, AccountFormCopy> = {
  savings: {
    nameLabel: 'Account name *',
    namePlaceholder: 'e.g. HDFC Savings',
    bankLabel: 'Bank',
    bankPlaceholder: 'e.g. HDFC Bank',
    nameRequired: 'Account name is required.',
  },
  credit_card: {
    nameLabel: 'Card name *',
    namePlaceholder: 'e.g. Amazon Pay ICICI Card',
    bankLabel: 'Issuer',
    bankPlaceholder: 'e.g. ICICI Bank',
    nameRequired: 'Card name is required.',
  },
  broker: {
    nameLabel: 'Broker name *',
    namePlaceholder: 'e.g. Zerodha',
    bankLabel: 'Broker',
    bankPlaceholder: 'e.g. Zerodha, Groww',
    nameRequired: 'Broker name is required.',
  },
}

export const accountFormCopy = (accountType: AccountType): AccountFormCopy =>
  ACCOUNT_FORM_COPY[accountType]