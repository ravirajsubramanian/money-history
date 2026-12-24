// Integration tests for the Debts flow: adding a debt with a category,
// EMI and notes, part and full payments, deletion with undo, net-worth
// impact, persistence, and credit cards living in the Debts section.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import  { useStore } from '../../core/useStore'
import  { InvestmentsPage } from '../../sections/investments/InvestmentsPage'
import  { AccountsPage } from '../../sections/accounts/AccountsPage'
import  { HomePage } from '../../sections/dashboard/HomePage'
import {
  netWorthAsOf,
} from '../../core/netWorth'
import type { StoreApi } from '../../core/useStore'
import type { ReactNode } from 'react'

const mount = (
  Page: (s: StoreApi) => ReactNode,
  { router = false }: { router?: boolean } = {},
) => {
  let store!: StoreApi
  const inner = (
    <Provider onReady={(s) => { store = s }} Page={Page} />
  )
  render(router ? <MemoryRouter>{inner}</MemoryRouter> : inner)
  return store
}

const Provider = ({
  onReady,
  Page,
}: {
  onReady: (s: StoreApi) => void
  Page: (s: StoreApi) => ReactNode
}) => {
  const store = useStore()
  onReady(store)
  return <div>{Page(store)}</div>
}

const seedBank = (store: StoreApi) => {
  let bankId = ''
  act(() => {
    bankId = store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 10_000,
    }).id
  })
  return bankId
}

const addDebtViaStore = (
  store: StoreApi,
  over: { name?: string; category?: 'mortgage' | 'loan' } = {},
) => {
  let debtId = ''
  act(() => {
    debtId = store.addDebt({
      name: over.name ?? 'Home mortgage',
      category: over.category ?? 'mortgage',
      currency: 'INR',
      originalAmount: 100_000,
      startDate: '2024-01-01',
      emiAmount: 25_000,
      notes: 'SBI home branch, plot 42',
    }).id
  })
  return debtId
}

// Opens the Add Debt modal and fills in the required fields.
const openAndFillDebt = (
  {
    name = 'Home mortgage',
    category = 'mortgage',
    amount = '100000',
    emi = '25000',
    notes = 'SBI home branch',
  }: {
    name?: string
    category?: 'mortgage' | 'loan'
    amount?: string
    emi?: string
    notes?: string
  } = {},
) => {
  fireEvent.click(screen.getByRole('button', { name: '+ Add Debt' }))
  fireEvent.change(screen.getByLabelText('Name *'), {
    target: { value: name },
  })
  fireEvent.change(screen.getByLabelText('Category'), {
    target: { value: category },
  })
  fireEvent.change(screen.getByLabelText('Original amount *'), {
    target: { value: amount },
  })
  if (emi !== '') {
    fireEvent.change(screen.getByLabelText('EMI amount (optional)'), {
      target: { value: emi },
    })
  }
  fireEvent.change(screen.getByLabelText('Notes (optional)'), {
    target: { value: notes },
  })
}

describe('debt store flow', () => {
  beforeEach(() => localStorage.clear())

  it('an outstanding debt reduces net worth and payments restore it', () => {
    const store = mount(() => null)
    seedBank(store)
    const debtId = addDebtViaStore(store)

    // 10,000 in the bank, 100,000 owed.
    expect(store.netWorth).toBe(10_000 - 100_000)

    // A part payment reduces the debt.
    act(() => {
      store.addDebtPayment(debtId, {
        date: '2024-02-01',
        amount: 10_000,
        notes: 'first installment',
      })
    })
    expect(store.netWorth).toBe(10_000 - 90_000)
    expect(store.debts[0].payments[0].kind).toBe('part')

    // The rest clears it in full.
    act(() => {
      store.addDebtPayment(debtId, {
        date: '2024-03-01',
        amount: 90_000,
        notes: '',
      })
    })
    expect(store.netWorth).toBe(10_000)
    expect(store.debts[0].payments[1].kind).toBe('full')
  })

  it('rejects a payment larger than the outstanding balance', () => {
    const store = mount(() => null)
    seedBank(store)
    const debtId = addDebtViaStore(store)

    expect(() =>
      store.addDebtPayment(debtId, {
        date: '2024-02-01',
        amount: 100_001,
        notes: '',
      }),
    ).toThrow(/outstanding balance/)
  })

  it('rejects a debt without a positive original amount', () => {
    const store = mount(() => null)
    expect(() =>
      store.addDebt({
        name: 'Bad debt',
        category: 'loan',
        currency: 'INR',
        originalAmount: 0,
        startDate: '2024-01-01',
        emiAmount: null,
        notes: '',
      }),
    ).toThrow(/greater than zero/)
  })

  it('historical snapshots reconstruct the debt at the cutoff', () => {
    const store = mount(() => null)
    seedBank(store)
    const debtId = addDebtViaStore(store)
    act(() => {
      store.addDebtPayment(debtId, {
        date: '2024-06-01',
        amount: 10_000,
        notes: '',
      })
    })

    // At the end of May the full 100,000 was still owed; by end of June the
    // payment counts.
    expect(netWorthAsOf({ accounts: store.accounts, actions: store.actions, investments: store.investments, debts: store.debts }, '2024-05-31')).toBe(
      10_000 - 100_000,
    )
    expect(netWorthAsOf({ accounts: store.accounts, actions: store.actions, investments: store.investments, debts: store.debts }, '2024-06-30')).toBe(
      10_000 - 90_000,
    )
  })

  it('persists debts across reloads', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    const debtId = addDebtViaStore(store)
    act(() => {
      store.addDebtPayment(debtId, {
        date: '2024-02-01',
        amount: 10_000,
        notes: 'first installment',
      })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('Home mortgage')
    expect(raw).toContain('mortgage')
    expect(raw).toContain('first installment')

    const reloaded = mount((s) => <InvestmentsPage store={s} />, { router: true })
    expect(reloaded.debts).toHaveLength(1)
    expect(reloaded.debts[0].name).toBe('Home mortgage')
    expect(reloaded.debts[0].payments).toHaveLength(1)
  })
})

describe('debts UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('adds a debt from the DebtForm', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)

    openAndFillDebt()
    fireEvent.click(screen.getByRole('button', { name: 'Add debt' }))

    await waitFor(() => {
      expect(store.debts).toHaveLength(1)
    })
    const debt = store.debts[0]
    expect(debt.name).toBe('Home mortgage')
    expect(debt.category).toBe('mortgage')
    expect(debt.originalAmount).toBe(100_000)
    expect(debt.emiAmount).toBe(25_000)
    expect(debt.notes).toBe('SBI home branch')

    expect(screen.getByText('Home mortgage')).toBeInTheDocument()
    expect(screen.getByText(/Mortgage loan/)).toBeInTheDocument()
    expect(screen.getByText(/EMI/)).toBeInTheDocument()
  })

  it('makes a part payment and then a full payment from the UI', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    addDebtViaStore(store)

    // Part payment: lower the amount before confirming.
    fireEvent.click(screen.getByRole('button', { name: 'Pay Home mortgage' }))
    fireEvent.change(screen.getByLabelText(/Payment amount/), {
      target: { value: '20000' },
    })
    expect(screen.getByRole('button', { name: 'Pay part' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pay part' }))

    await waitFor(() => {
      expect(store.debts[0].payments).toHaveLength(1)
    })
    expect(store.debts[0].payments[0].kind).toBe('part')
    expect(store.debts[0].originalAmount - 20_000).toBe(80_000)

    // Full payment: the amount is pre-filled with the outstanding balance.
    fireEvent.click(screen.getByRole('button', { name: 'Pay Home mortgage' }))
    const input = screen.getByLabelText(/Payment amount/)
    expect(input).toHaveValue(80_000)
    expect(screen.getByRole('button', { name: 'Pay in full' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pay in full' }))

    await waitFor(() => {
      expect(store.debts[0].payments).toHaveLength(2)
    })
    expect(store.debts[0].payments[1].kind).toBe('full')
    // A cleared debt shows as Cleared and offers no more payments.
    expect(screen.getByText('Cleared')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Pay Home mortgage' }),
    ).not.toBeInTheDocument()
  })

  it('edits a debt from the Edit modal', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    const debtId = addDebtViaStore(store)

    fireEvent.click(screen.getByRole('button', { name: 'Edit Home mortgage' }))
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Home loan' },
    })
    fireEvent.change(screen.getByLabelText('Original amount *'), {
      target: { value: '120000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => {
      expect(store.debts[0].name).toBe('Home loan')
    })
    expect(store.debts[0].id).toBe(debtId)
    expect(store.debts[0].originalAmount).toBe(120_000)
    expect(store.debts[0].currency).toBe('INR')
  })

  it('gates the edit save with a hint when a payment would be stranded', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    const debtId = addDebtViaStore(store)
    act(() => {
      store.addDebtPayment(debtId, {
        date: '2024-02-01',
        amount: 10_000,
        notes: '',
      })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Edit Home mortgage' }))
    // Valid as opened: the hint is gone and the save button is enabled.
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()

    // Moving the start date past the recorded payment is refused before
    // the click: the button is gated and the hint names the rule.
    fireEvent.change(screen.getByLabelText('Start date'), {
      target: { value: '2024-03-01' },
    })
    expect(
      screen.getByText(/start date cannot move past them/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Save changes' }),
    ).toBeDisabled()

    // Moving it back clears the hint and re-enables the save.
    fireEvent.change(screen.getByLabelText('Start date'), {
      target: { value: '2024-01-01' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Save changes' }),
    ).toBeEnabled()
  })

  it('deletes a debt and undoes the deletion', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    addDebtViaStore(store)

    fireEvent.click(screen.getByRole('button', { name: 'Delete Home mortgage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete debt' }))
    await waitFor(() => expect(store.debts).toHaveLength(0))

    act(() => store.undoDelete())
    await waitFor(() => expect(store.debts).toHaveLength(1))
    expect(store.debts[0].name).toBe('Home mortgage')
  })

  it('shows debts in the dashboard net worth', async () => {
    const store = mount((s) => <HomePage store={s} />, { router: true })
    seedBank(store)
    addDebtViaStore(store)

    expect(store.netWorth).toBe(10_000 - 100_000)
    expect(screen.getByText(/1 debt/)).toBeInTheDocument()
  })
})

describe('form validation hints', () => {
  beforeEach(() => localStorage.clear())

  it('lists what the gated Add Debt button is still waiting for', () => {
    mount((s) => <InvestmentsPage store={s} />, { router: true })

    fireEvent.click(screen.getByRole('button', { name: '+ Add Debt' }))
    const addBtn = screen.getByRole('button', { name: 'Add debt' })
    expect(addBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(screen.getByText('The debt name is required.')).toBeInTheDocument()
    expect(
      screen.getByText('Enter the original amount as a number.'),
    ).toBeInTheDocument()

    // The name is filled; only the amount reason is left.
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Home mortgage' },
    })
    expect(
      screen.queryByText('The debt name is required.'),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Enter the original amount as a number.'),
    ).toBeInTheDocument()

    // A non-positive amount gets its own reason.
    fireEvent.change(screen.getByLabelText('Original amount *'), {
      target: { value: '0' },
    })
    expect(
      screen.getByText('The original amount must be greater than zero.'),
    ).toBeInTheDocument()

    // Once valid, the hint is gone and the button is enabled.
    fireEvent.change(screen.getByLabelText('Original amount *'), {
      target: { value: '100000' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(addBtn).toBeEnabled()
  })

  it('explains why the Pay button is gated on an overpayment', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, {
      router: true,
    })
    seedBank(store)
    addDebtViaStore(store)

    // Pre-filled with the balance: valid as opened, no hint.
    fireEvent.click(screen.getByRole('button', { name: 'Pay Home mortgage' }))
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Pay in full' }),
    ).toBeEnabled()

    // Above the balance: the hint names the rule and the button is gated.
    fireEvent.change(screen.getByLabelText(/Payment amount/), {
      target: { value: '150000' },
    })
    expect(
      screen.getByText(
        'The payment amount cannot be more than the outstanding balance.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pay part' })).toBeDisabled()

    // Back to a part payment: the hint is gone.
    fireEvent.change(screen.getByLabelText(/Payment amount/), {
      target: { value: '20000' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pay part' })).toBeEnabled()
  })
})

describe('credit cards in the debts section', () => {
  beforeEach(() => localStorage.clear())

  const seedCard = (store: StoreApi) => {
    let cardId = ''
    act(() => {
      store.addAccount({
        name: 'Bank Account 2',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 10_000,
      })
      cardId = store.addAccount({
        name: 'Amazon Pay ICICI',
        bank: 'ICICI',
        currency: 'INR',
        openingBalance: 0,
        accountType: 'credit_card',
      }).id
      store.addAction({
        type: 'creditBill',
        date: '2024-01-05',
        amount: -2500,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: cardId,
        sourceLabel: '',
        notes: 'January bill',
      })
    })
    return cardId
  }

  it('lists credit cards under the Debts section with their balance', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedCard(store)

    // The card (with its debt balance) shows in the Debts section…
    expect(screen.getByText('Amazon Pay ICICI')).toBeInTheDocument()
    expect(screen.getByText(/Credit card · ICICI/)).toBeInTheDocument()
    // …everything about the card is unchanged: it is still a credit_card
    // account whose balance reflects the bill.
    const card = store.accounts.find((a) => a.accountType === 'credit_card')!
    expect(card.accountType).toBe('credit_card')
    expect(store.netWorth).toBe(10_000 - 2500)
  })

  it('does not offer delete for a linked credit card', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedCard(store) // the card has a linked bill

    // The delete button is replaced by an explanation instead of silently
    // refusing the delete.
    expect(
      screen.queryByRole('button', { name: 'Delete Amazon Pay ICICI' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('Linked — cannot delete')).toBeInTheDocument()
  })

  it('hides credit cards from the Accounts page', () => {
    const store = mount((s) => <AccountsPage store={s} />, { router: true })
    seedCard(store)

    // The bank account is listed; the card is not (it lives under Debts).
    expect(screen.getByText('Bank Account 2')).toBeInTheDocument()
    expect(screen.queryByText('Amazon Pay ICICI')).not.toBeInTheDocument()
    // The account itself is untouched in the store.
    expect(
      store.accounts.filter((a) => a.accountType === 'credit_card'),
    ).toHaveLength(1)
  })
})
