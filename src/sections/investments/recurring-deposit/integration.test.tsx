// Integration tests for the recurring-deposit investment type: creating an
// RD from the InvestmentForm (maturity derived from the term), recording
// monthly deposits (bank balance drops, net worth unchanged), deleting a
// deposit or the whole RD with undo, and persistence across reloads.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import  { useStore } from '../../../core/useStore'
import {
  accountBalance,
} from '../../../sections/accounts/logic'
import  { InvestmentsPage } from '../../../sections/investments/InvestmentsPage'
import type { StoreApi } from '../../../core/useStore'
import type { ReactNode } from 'react'
import type {
  RecurringDepositInvestment,
} from '../../../sections/investments/recurring-deposit/types'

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

// Adds a bank account, returning its id.
const seedBank = (store: StoreApi) => {
  let bankId = ''
  act(() => {
    bankId = store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 50_000,
    }).id
  })
  return bankId
}

// Opens the Add Investment modal, picks the recurring-deposit kind and fills
// in the fields the kind needs.
const openAndFillRD = (
  store: StoreApi,
  {
    name = 'My RD',
    monthly = '5000',
    term = '12',
    startDate = '2024-01-15',
  }: {
    name?: string
    monthly?: string
    term?: string
    startDate?: string
  } = {},
) => {
  const bankId = store.accounts.find((a) => a.accountType === 'savings')!.id
  fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
  fireEvent.click(screen.getByRole('button', { name: 'Fixed income' }))
  fireEvent.click(screen.getByRole('button', { name: 'Recurring deposit' }))
  fireEvent.change(screen.getByLabelText('Name *'), {
    target: { value: name },
  })
  fireEvent.change(screen.getByLabelText('Monthly amount *'), {
    target: { value: monthly },
  })
  fireEvent.change(screen.getByLabelText('Term (months) *'), {
    target: { value: term },
  })
  fireEvent.change(screen.getByLabelText('Funded from (bank account) *'), {
    target: { value: bankId },
  })
  fireEvent.change(screen.getByLabelText('Interest rate % p.a. *'), {
    target: { value: '6.8' },
  })
  fireEvent.change(screen.getByLabelText('Start date *'), {
    target: { value: startDate },
  })
}

describe('recurring deposit store flow', () => {
  beforeEach(() => localStorage.clear())

  it('creating an RD moves no money until a deposit is recorded', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    act(() => {
      store.addRecurringDeposit({
        name: 'My RD',
        currency: 'INR',
        monthlyAmount: 5_000,
        termMonths: 12,
        fundingAccountId: bankId,
        brokerAccountId: null,
        startDate: '2024-01-15',
        interestRatePct: 6.8,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      })
    })

    const inv = store.investments[0] as RecurringDepositInvestment
    expect(inv.type).toBe('recurring_deposit')
    expect(inv.maturityDate).toBe('2025-01-15')
    expect(inv.deposits).toEqual([])
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(50_000)
    expect(store.netWorth).toBe(50_000)
  })

  it('recording a deposit draws from the bank and leaves net worth intact', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)
    let rdId = ''
    act(() => {
      rdId = store
        .addRecurringDeposit({
          name: 'My RD',
          currency: 'INR',
          monthlyAmount: 5_000,
          termMonths: 12,
          fundingAccountId: bankId,
          brokerAccountId: null,
          startDate: '2024-01-15',
          interestRatePct: 7.1,
          interestPayout: 'on_maturity',
          maturityHandling: 'reinvest_all',
        })
        .id
    })

    act(() => {
      store.recordRDDeposit(rdId, { date: '2024-01-15', amount: 5_000 })
      store.recordRDDeposit(rdId, { date: '2024-02-15', amount: 5_000 })
    })

    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(40_000)
    expect(store.netWorth).toBe(50_000)
    const inv = store.investments[0] as RecurringDepositInvestment
    expect(inv.deposits).toHaveLength(2)
  })

  it('rejects an RD with a non-positive monthly amount', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    expect(() =>
      store.addRecurringDeposit({
        name: 'Bad RD',
        currency: 'INR',
        monthlyAmount: 0,
        termMonths: 12,
        fundingAccountId: bankId,
        brokerAccountId: null,
        startDate: '2024-01-15',
        interestRatePct: 7.1,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      }),
    ).toThrow(/greater than zero/)
  })

  it('rejects a fractional term', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    expect(() =>
      store.addRecurringDeposit({
        name: 'Bad RD',
        currency: 'INR',
        monthlyAmount: 5_000,
        termMonths: 6.5,
        fundingAccountId: bankId,
        brokerAccountId: null,
        startDate: '2024-01-15',
        interestRatePct: 7.1,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      }),
    ).toThrow(/whole number of months/)
  })

  it('rejects a deposit with a non-positive amount', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)
    let rdId = ''
    act(() => {
      rdId = store
        .addRecurringDeposit({
          name: 'My RD',
          currency: 'INR',
          monthlyAmount: 5_000,
          termMonths: 12,
          fundingAccountId: bankId,
          brokerAccountId: null,
          startDate: '2024-01-15',
          interestRatePct: 7.1,
          interestPayout: 'on_maturity',
          maturityHandling: 'reinvest_all',
        })
        .id
    })

    expect(() =>
      store.recordRDDeposit(rdId, { date: '2024-01-15', amount: 0 }),
    ).toThrow(/greater than zero/)
  })

  it('persists recurring deposits across reloads', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)
    let rdId = ''
    act(() => {
      rdId = store
        .addRecurringDeposit({
          name: 'My RD',
          currency: 'INR',
          monthlyAmount: 5_000,
          termMonths: 12,
          fundingAccountId: bankId,
          brokerAccountId: null,
          startDate: '2024-01-15',
          interestRatePct: 6.8,
          interestPayout: 'on_maturity',
          maturityHandling: 'reinvest_all',
        })
        .id
      store.recordRDDeposit(rdId, { date: '2024-01-15', amount: 5_000 })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('"recurring_deposit"')
    expect(raw).toContain('My RD')

    const reloaded = mount((s) => <InvestmentsPage store={s} />, { router: true })
    expect(reloaded.investments).toHaveLength(1)
    const inv = reloaded.investments[0] as RecurringDepositInvestment
    expect(inv.type).toBe('recurring_deposit')
    expect(inv.deposits).toHaveLength(1)
  })
})

describe('recurring deposit UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('gates the add form with a Still needed hint that clears when filled', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)

    fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fixed income' }))
    fireEvent.click(screen.getByRole('button', { name: 'Recurring deposit' }))
    const addBtn = screen.getByRole('button', { name: 'Add investment' })
    expect(addBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(screen.getByText('The deposit name is required.')).toBeInTheDocument()
    expect(
      screen.getByText(
        'The term must be a whole number of months greater than zero.',
      ),
    ).toBeInTheDocument()

    const bankId = store.accounts.find((a) => a.accountType === 'savings')!.id
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'My RD' },
    })
    fireEvent.change(screen.getByLabelText('Monthly amount *'), {
      target: { value: '5000' },
    })
    fireEvent.change(screen.getByLabelText('Term (months) *'), {
      target: { value: '12' },
    })
    fireEvent.change(screen.getByLabelText('Funded from (bank account) *'), {
      target: { value: bankId },
    })
    fireEvent.change(screen.getByLabelText('Interest rate % p.a. *'), {
      target: { value: '6.8' },
    })

    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(addBtn).toBeEnabled()
  })

  it('gates the deposit form until the amount paid is a positive number', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillRD(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(
      screen.getByRole('button', { name: 'Record deposit for My RD' }),
    )
    const recordBtn = screen.getByRole('button', { name: 'Record deposit' })
    expect(recordBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText('Enter the amount paid as a number.'),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Amount paid \*/), {
      target: { value: '0' },
    })
    expect(
      screen.getByText('The amount paid must be greater than zero.'),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Amount paid \*/), {
      target: { value: '5000' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(recordBtn).toBeEnabled()
  })

  it('adds an RD from the InvestmentForm', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)

    openAndFillRD(store)
    // An RD has no lump-sum principal and no maturity date to enter.
    expect(screen.queryByLabelText('Principal *')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Maturity date *')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))

    await waitFor(() => {
      expect(store.investments).toHaveLength(1)
    })
    const inv = store.investments[0] as RecurringDepositInvestment
    expect(inv.type).toBe('recurring_deposit')
    expect(inv.name).toBe('My RD')
    expect(inv.monthlyAmount).toBe(5_000)
    expect(inv.termMonths).toBe(12)
    expect(inv.fundingAccountId).toBe(bankId)
    expect(inv.maturityDate).toBe('2025-01-15')

    // The card shows the schedule; the bank is untouched until a deposit.
    const card = screen.getByText('My RD').closest('li')
    expect(card?.textContent).toContain('₹5,000.00/month × 12 months')
    expect(card?.textContent).toContain('funded from Bank Account 2')
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(50_000)
  })

  it('records a deposit from the holding card and undoes its deletion', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)
    openAndFillRD(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Record deposit for My RD' }))
    fireEvent.change(screen.getByLabelText('Date'), {
      target: { value: '2024-01-15' },
    })
    fireEvent.change(
      screen.getByLabelText(/Amount paid \*/),
      { target: { value: '5000' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Record deposit' }))
    await waitFor(() => {
      const inv = store.investments[0] as RecurringDepositInvestment
      expect(inv.deposits).toHaveLength(1)
    })

    // The deposit has drawn from the bank; net worth is unchanged.
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(45_000)
    expect(store.netWorth).toBe(50_000)

    // Deleting the deposit is undoable through the store API; the delete
    // asks for confirmation first.
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Delete deposit of 15 Jan 2024 on My RD',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete deposit' }))
    await waitFor(() => {
      const inv = store.investments[0] as RecurringDepositInvestment
      expect(inv.deposits).toHaveLength(0)
    })
    expect(accountBalance(bank, store.actions, store.investments)).toBe(50_000)

    act(() => store.undoDelete())
    await waitFor(() => {
      const inv = store.investments[0] as RecurringDepositInvestment
      expect(inv.deposits).toHaveLength(1)
    })
    expect(accountBalance(bank, store.actions, store.investments)).toBe(45_000)
  })

  it('deletes an RD and undoes the deletion', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillRD(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Delete My RD' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(0))

    act(() => store.undoDelete())
    await waitFor(() => expect(store.investments).toHaveLength(1))
  })

  it('returns recorded deposits to the bank when an RD is deleted', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)
    openAndFillRD(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    // Record one deposit through the store so there is money in the RD.
    act(() => {
      store.recordRDDeposit(store.investments[0].id, {
        date: '2024-01-15',
        amount: 5_000,
      })
    })
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(45_000)

    fireEvent.click(screen.getByRole('button', { name: 'Delete My RD' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(0))

    // Deleting puts the deposits back, as the confirmation copy promises.
    expect(accountBalance(bank, store.actions, store.investments)).toBe(50_000)
  })
})
describe('recurring deposit edit flow', () => {
  beforeEach(() => localStorage.clear())

  it('edits an RD from its card and re-derives the maturity date', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillRD(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Edit My RD' }))
    expect(screen.getByLabelText('Name *')).toHaveValue('My RD')
    expect(screen.getByLabelText('Monthly amount *')).toHaveValue(5000)
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Renamed RD' },
    })
    fireEvent.change(screen.getByLabelText('Term (months) *'), {
      target: { value: '24' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull(),
    )
    const inv = store.investments[0]
    if (inv.type !== 'recurring_deposit') throw new Error('expected an RD')
    expect(inv.name).toBe('Renamed RD')
    expect(inv.termMonths).toBe(24)
    expect(inv.maturityDate).toBe('2026-01-15')
    expect(screen.getByText('Renamed RD')).toBeInTheDocument()
  })

  it('refuses an edit that would push a recorded deposit out of the window', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)
    openAndFillRD(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))
    const rdId = store.investments[0].id
    act(() =>
      store.recordRDDeposit(rdId, { date: '2024-03-15', amount: 5_000 }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Edit My RD' }))
    // Moving the start date past the recorded deposit is refused with the
    // error shown in the modal, which stays open.
    fireEvent.change(screen.getByLabelText('Start date *'), {
      target: { value: '2024-04-01' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() =>
      expect(screen.getByText(/outside the new term window/)).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
    const inv = store.investments[0]
    if (inv.type !== 'recurring_deposit') throw new Error('expected an RD')
    expect(inv.startDate).toBe('2024-01-15')
    expect(bankId).toBeTruthy()
  })

  it('refuses an undo of a deposit whose term window was edited away', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillRD(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))
    const rdId = store.investments[0].id
    act(() =>
      store.recordRDDeposit(rdId, { date: '2024-01-15', amount: 5_000 }),
    )

    // Delete the deposit through the UI so the undo record is set.
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Delete deposit of 15 Jan 2024 on My RD',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete deposit' }))
    await waitFor(() => {
      const inv = store.investments[0] as RecurringDepositInvestment
      expect(inv.deposits).toHaveLength(0)
    })

    // Edit the term between the delete and the undo — with the deposit
    // gone the edit is allowed, but the deleted deposit now falls outside
    // the window.
    fireEvent.click(screen.getByRole('button', { name: 'Edit My RD' }))
    fireEvent.change(screen.getByLabelText('Start date *'), {
      target: { value: '2024-02-01' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Save changes' }),
      ).toBeNull(),
    )

    // Undo is refused: the deposit falls outside the current term window.
    act(() => store.undoDelete())
    await waitFor(() => expect(store.error).toMatch(/term window/))
    const inv = store.investments[0] as RecurringDepositInvestment
    expect(inv.deposits).toHaveLength(0)
    // The undo record is intact, so the user can retry after fixing the
    // term.
    expect(store.lastDeleted?.kind).toBe('rd_deposit')
  })
})
