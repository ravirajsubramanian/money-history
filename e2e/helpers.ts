// Shared page-object helpers for the E2E suite. Every helper is composed of
// named test.step wrappers so a failure reports exactly which flow action
// broke, matching the style of the original accounts-homepage spec.
import { test, expect, type Page, type Locator } from '@playwright/test'
import { formatCurrency } from '../src/shared/format'

export interface NewAccount {
  name: string
  bank: string
  openingBalance: string
}

// The Add Account form's field labels vary with the account kind
// (src/sections/accounts/formLabels.ts); the helper picks the copy per kind.
const KIND_FIELD_LABELS: Record<
  'Bank account' | 'Credit card',
  { name: string; bank: string }
> = {
  'Bank account': { name: 'Account name *', bank: 'Bank' },
  'Credit card': { name: 'Card name *', bank: 'Issuer' },
}

// Adds one account (bank or credit card) through the Accounts page's
// "Add Account" modal and verifies it lands in the account list.
export const addAccount = async (
  page: Page,
  acct: NewAccount,
  kind: 'Bank account' | 'Credit card',
): Promise<void> => {
  await test.step(`open the Add Account form on /accounts`, async () => {
    await page.goto('/#/accounts')
    await expect(
      page.getByRole('heading', { name: 'Accounts' }),
    ).toBeVisible()
    await page.getByRole('button', { name: '+ Add Account' }).click()
    await expect(page.getByRole('dialog', { name: 'Add Account' })).toBeVisible()
  })

  const labels = KIND_FIELD_LABELS[kind]

  await test.step(
    `fill in "${acct.name}" (kind: ${kind}, bank: ${acct.bank}, opening balance: ${acct.openingBalance})`,
    async () => {
      await page
        .getByRole('dialog', { name: 'Add Account' })
        .getByRole('button', { name: kind })
        .click()
      await page.getByLabel(labels.name).fill(acct.name)
      await page.getByLabel(labels.bank, { exact: true }).fill(acct.bank)
      await page.getByLabel('Opening balance').fill(acct.openingBalance)
    },
  )

  await test.step(`click "Add account" for "${acct.name}"`, async () => {
    await page
      .getByRole('dialog', { name: 'Add Account' })
      .getByRole('button', { name: 'Add account', exact: true })
      .click()
  })

  await test.step(`verify "${acct.name}" was accepted`, async () => {
    await expect(
      page.getByRole('dialog', { name: 'Add Account' }),
      `Expected the Add Account dialog to close after saving "${acct.name}"`,
    ).toBeHidden()
    // Bank accounts appear in the account list; credit cards deliberately do
    // not (they live in the Debts section instead), so only banks are checked.
    if (kind === 'Bank account') {
      await expect(
        page
          .locator('ul.account-list')
          .getByRole('listitem')
          .filter({ hasText: acct.name }),
        `Expected account "${acct.name}" to appear in the account list`,
      ).toBeVisible()
    }
  })
}

export const addBankAccount = (page: Page, acct: NewAccount) =>
  addAccount(page, acct, 'Bank account')

export const addCreditCard = (page: Page, acct: NewAccount) =>
  addAccount(page, acct, 'Credit card')

// Locates a list item (account / debt / investment) by its exact name, so a
// name that is a substring of another name or of a type label (e.g. the word
// "Savings" in "ICICI Bank · Savings") cannot cause a strict-mode clash.
export const namedItem = (page: Page, name: string): Locator =>
  page
    .locator('.account-item')
    .filter({
      has: page.locator('.account-item-name', {
        hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
      }),
    })

// Verifies the balance shown for an account in the /accounts list. Navigates
// to the Accounts page first, so callers can use it from any page.
export const expectAccountBalance = async (
  page: Page,
  name: string,
  balance: number,
): Promise<void> => {
  await test.step(
    `verify the balance of "${name}" is ${formatCurrency(balance)}`,
    async () => {
      await page.goto('/#/accounts')
      await expect(
        namedItem(page, name).locator('.account-item-balance'),
        `Expected account "${name}" to show a balance of ${formatCurrency(balance)}`,
      ).toHaveText(formatCurrency(balance))
    },
  )
}

interface RecordActionOptions {
  // The segmented button label of the action type, e.g. 'Income (salary)'.
  type: string
  amount: string
  // Fills the type-specific fields (accounts, source, payee, fund, …).
  fill: (dialog: Locator) => Promise<void>
  // Text that identifies the recorded action in the history list.
  historyText: string
}

// Records one cash-flow action through the "Record Action" modal.
export const recordAction = async (
  page: Page,
  opts: RecordActionOptions,
): Promise<void> => {
  await test.step(`open the Record Action form`, async () => {
    await page.goto('/#/cash-flow')
    await expect(page.getByRole('heading', { name: 'Cash Flow' })).toBeVisible()
    await page.getByRole('button', { name: '+ Record Action' }).click()
    await expect(
      page.getByRole('dialog', { name: 'Record Action' }),
    ).toBeVisible()
  })

  const dialog = page.getByRole('dialog', { name: 'Record Action' })

  await test.step(`choose action type "${opts.type}"`, async () => {
    await dialog.getByRole('button', { name: opts.type, exact: true }).click()
  })

  await test.step(`fill amount ${opts.amount} and the type-specific fields`, async () => {
    await dialog.getByLabel('Amount *').fill(opts.amount)
    await opts.fill(dialog)
  })

  await test.step(`click "Record"`, async () => {
    await dialog.getByRole('button', { name: 'Record', exact: true }).click()
    await expect(dialog).toBeHidden()
  })

  await test.step(
    `verify the action "${opts.historyText}" appears in the history`,
    async () => {
      await expect(
        page
          .locator('.action-item')
          .filter({ hasText: opts.historyText })
          .first(),
        `Expected a recorded action matching "${opts.historyText}" in the history list`,
      ).toBeVisible()
    },
  )
}

export const recordSalary = (
  page: Page,
  {
    amount,
    source,
    depositInto,
  }: { amount: string; source: string; depositInto: string },
): Promise<void> =>
  recordAction(page, {
    type: 'Income (salary)',
    amount,
    fill: async (dialog) => {
      await dialog.getByLabel('From (external source)').fill(source)
      await dialog.getByLabel('Deposit into').selectOption(depositInto)
    },
    historyText: source,
  })

export const recordTransfer = (
  page: Page,
  {
    amount,
    from,
    to,
  }: { amount: string; from: string; to: string },
): Promise<void> =>
  recordAction(page, {
    type: 'Transfer',
    amount,
    fill: async (dialog) => {
      await dialog.getByLabel('From', { exact: true }).selectOption(from)
      await dialog.getByLabel('To', { exact: true }).selectOption(to)
    },
    historyText: `Transfer from ${from} to ${to}`,
  })

export const recordPayment = (
  page: Page,
  {
    amount,
    from,
    payee,
  }: { amount: string; from: string; payee: string },
): Promise<void> =>
  recordAction(page, {
    type: 'Pay external payee',
    amount,
    fill: async (dialog) => {
      await dialog.getByLabel('Paid from').selectOption(from)
      await dialog.getByLabel('Payee *').fill(payee)
    },
    historyText: `Paid ${payee}`,
  })

export const recordCreditBill = (
  page: Page,
  { amount, card }: { amount: string; card: string },
): Promise<void> =>
  recordAction(page, {
    // The bill amount is entered as a negative number.
    type: 'Credit card bill',
    amount,
    fill: async (dialog) => {
      await dialog.getByLabel('Credit card').selectOption(card)
    },
    historyText: `Card bill – ${card}`,
  })

export const recordSip = (
  page: Page,
  {
    amount,
    from,
    fund,
  }: { amount: string; from: string; fund: string },
): Promise<void> =>
  recordAction(page, {
    type: 'SIP',
    amount,
    fill: async (dialog) => {
      await dialog.getByLabel('Paid from').selectOption(from)
      await dialog.getByLabel('Mutual fund *').selectOption(fund)
    },
    historyText: 'SIP deduction',
  })

export interface NewFixedDeposit {
  name: string
  principal: string
  fundingAccount: string
  interestRatePct: string
  maturityDate: string
}

// Adds a fixed deposit through the Investments page's "Add Investment"
// modal and verifies the holding appears in the investments list.
export const addFixedDeposit = async (
  page: Page,
  fd: NewFixedDeposit,
): Promise<void> => {
  await test.step(`open the Add Investment form on /investments`, async () => {
    await page.goto('/#/investments')
    await expect(
      page.getByRole('heading', { name: 'Investments & Debts' }),
    ).toBeVisible()
    await page.getByRole('button', { name: '+ Add Investment' }).click()
    await page.getByRole('button', { name: 'Fixed income' }).click()
    await expect(
      page.getByRole('dialog', { name: 'Add Investment – Fixed deposit' }),
    ).toBeVisible()
  })

  const dialog = page.getByRole('dialog', {
    name: 'Add Investment – Fixed deposit',
  })

  await test.step(
    `fill in FD "${fd.name}" (principal: ${fd.principal}, funded from: ${fd.fundingAccount}, rate: ${fd.interestRatePct}%, maturity: ${fd.maturityDate})`,
    async () => {
      await dialog.getByLabel('Name *').fill(fd.name)
      await dialog.getByLabel('Principal *').fill(fd.principal)
      await dialog
        .getByLabel('Funded from (bank account) *')
        .selectOption(fd.fundingAccount)
      await dialog.getByLabel('Interest rate % p.a. *').fill(fd.interestRatePct)
      await dialog.getByLabel('Maturity date *').fill(fd.maturityDate)
    },
  )

  await test.step(`click "Add investment" for "${fd.name}"`, async () => {
    await dialog.getByRole('button', { name: 'Add investment' }).click()
  })

  await test.step(`verify FD "${fd.name}" appears in the investments list`, async () => {
    await expect(
      page
        .locator('.account-item', { hasText: fd.name })
        .filter({ has: page.getByText(formatCurrency(parseFloat(fd.principal))) })
        .first(),
      `Expected fixed deposit "${fd.name}" in the investments list`,
    ).toBeVisible()
  })
}

// Adds an empty mutual-fund security holding ("Mutual funds" kind), which a
// SIP can then invest in.
export const addMutualFund = async (page: Page, name: string): Promise<void> => {
  await test.step(`open the Add Investment form`, async () => {
    await page.goto('/#/investments')
    await page.getByRole('button', { name: '+ Add Investment' }).click()
    await page.getByRole('button', { name: 'Equity' }).click()
    await expect(
      page.getByRole('dialog', { name: /Add Investment – / }),
    ).toBeVisible()
  })

  const dialog = page.getByRole('dialog', { name: /Add Investment – / })

  await test.step(`choose kind "Mutual funds" and name "${name}"`, async () => {
    await dialog.getByRole('button', { name: 'Mutual funds' }).click()
    await dialog.getByLabel('Name *').fill(name)
  })

  await test.step(`click "Add investment" for mutual fund "${name}"`, async () => {
    await dialog.getByRole('button', { name: 'Add investment' }).click()
  })

  await test.step(`verify mutual fund "${name}" appears in the investments list`, async () => {
    await expect(
      page.locator('.account-item', { hasText: name }).first(),
      `Expected mutual fund "${name}" in the investments list`,
    ).toBeVisible()
  })
}

export interface NewDebt {
  name: string
  amount: string
  category?: 'Mortgage loan' | 'Loan' | 'Others'
  emiAmount?: string
  provider?: string
  // Explicit start date (YYYY-MM-DD); defaults to the form's today. Set it
  // when a flow records payments dated earlier this month.
  startDate?: string
}

// Adds a debt through the Investments & Debts page's "Add Debt" modal and
// verifies it appears in the Debts section.
export const addDebt = async (page: Page, debt: NewDebt): Promise<void> => {
  await test.step(`open the Add Debt form`, async () => {
    await page.goto('/#/investments')
    await page.getByRole('button', { name: '+ Add Debt' }).click()
    await expect(page.getByRole('dialog', { name: 'Add Debt' })).toBeVisible()
  })

  const dialog = page.getByRole('dialog', { name: 'Add Debt' })

  await test.step(
    `fill in debt "${debt.name}" (amount: ${debt.amount}${debt.category ? `, category: ${debt.category}` : ''})`,
    async () => {
      await dialog.getByLabel('Name *').fill(debt.name)
      if (debt.category) {
        await dialog.getByLabel('Category').selectOption({ label: debt.category })
      }
      await dialog.getByLabel('Original amount *').fill(debt.amount)
      if (debt.startDate !== undefined) {
        await dialog.getByLabel('Start date').fill(debt.startDate)
      }
      if (debt.emiAmount !== undefined) {
        await dialog.getByLabel('EMI amount (optional)').fill(debt.emiAmount)
      }
      if (debt.provider !== undefined) {
        await dialog.getByLabel('Loan provider (optional)').fill(debt.provider)
      }
    },
  )

  await test.step(`click "Add debt" for "${debt.name}"`, async () => {
    await dialog.getByRole('button', { name: 'Add debt' }).click()
  })

  await test.step(`verify debt "${debt.name}" appears in the Debts section`, async () => {
    await expect(
      page
        .locator('section.widget', {
          has: page.getByRole('heading', { name: 'Debts', exact: true }),
        })
        .locator('.account-item', { hasText: debt.name }),
      `Expected debt "${debt.name}" in the Debts section`,
    ).toBeVisible()
  })
}

// Confirms a delete from a confirmation dialog titled by the given text and
// clicks its primary (destructive) button.
export const confirmDelete = async (
  page: Page,
  dialogTitle: string | RegExp,
  primaryButton: string,
): Promise<void> => {
  await test.step(`confirm the "${primaryButton}" dialog`, async () => {
    const dialog = page.getByRole('dialog', { name: dialogTitle })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: primaryButton }).click()
    await expect(dialog).toBeHidden()
  })
}