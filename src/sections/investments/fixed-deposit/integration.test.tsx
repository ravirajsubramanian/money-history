// Integration tests for the Investments & Debts flow: creating a fixed
// deposit (principal deducted from the funding bank account, net worth
// unchanged), deleting it with undo, and persistence across reloads.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import  { useStore } from '../../../core/useStore'
import {
  accountBalance,
} from '../../../sections/accounts/logic'
import  { InvestmentsPage } from '../../../sections/investments/InvestmentsPage'
import  { HomePage } from '../../../sections/dashboard/HomePage'
import type { StoreApi } from '../../../core/useStore'
import type { ReactNode } from 'react'
import type {
  FixedDepositInvestment,
} from '../../../sections/investments/fixed-deposit/types'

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

// Adds a bank account 2, returning its id.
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

// Opens the Add Investment modal and fills in the required fields.
const openAndFill = (
  store: StoreApi,
  {
    name = 'Emergency Fund FD',
    principal = '5000',
    maturity = '2029-01-15',
  }: { name?: string; principal?: string; maturity?: string } = {},
) => {
  const bankId = store.accounts.find((a) => a.accountType === 'savings')!.id
  fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
  fireEvent.click(screen.getByRole('button', { name: 'Fixed income' }))
  fireEvent.change(screen.getByLabelText('Name *'), {
    target: { value: name },
  })
  fireEvent.change(screen.getByLabelText('Principal *'), {
    target: { value: principal },
  })
  fireEvent.change(screen.getByLabelText('Funded from (bank account) *'), {
    target: { value: bankId },
  })
  fireEvent.change(screen.getByLabelText('Interest rate % p.a. *'), {
    target: { value: '7.1' },
  })
  fireEvent.change(screen.getByLabelText('Maturity date *'), {
    target: { value: maturity },
  })
}

describe('investment store flow', () => {
  beforeEach(() => localStorage.clear())

  it('funding an FD deducts from the bank and leaves net worth intact', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    act(() => {
      store.addInvestment({
        type: 'fixed_deposit',
        name: 'Emergency Fund FD',
        currency: 'INR',
        principal: 5000,
        fundingAccountId: bankId,
        brokerAccountId: null,
        startDate: '2024-01-15',
        maturityDate: '2029-01-15',
        interestRatePct: 7.1,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      })
    })

    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(5000)
    // The move itself keeps net worth intact.
    expect(store.netWorth).toBe(10_000)
  })

  it('rejects an FD with a non-positive principal', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    expect(() =>
      store.addInvestment({
        type: 'fixed_deposit',
        name: 'Bad FD',
        currency: 'INR',
        principal: 0,
        fundingAccountId: bankId,
        brokerAccountId: null,
        startDate: '2024-01-15',
        maturityDate: '2029-01-15',
        interestRatePct: 7.1,
        interestPayout: 'monthly',
        maturityHandling: 'credit_to_savings',
      }),
    ).toThrow(/greater than zero/)
  })

  it('rejects funding an FD from a credit card', () => {
    const store = mount(() => null)
    let cardId = ''
    act(() => {
      seedBank(store)
      cardId = store.addAccount({
        name: 'Amazon Pay ICICI',
        bank: 'ICICI',
        currency: 'INR',
        openingBalance: 0,
        accountType: 'credit_card',
      }).id
    })

    expect(() =>
      store.addInvestment({
        type: 'fixed_deposit',
        name: 'Bad FD',
        currency: 'INR',
        principal: 1000,
        fundingAccountId: cardId,
        brokerAccountId: null,
        startDate: '2024-01-15',
        maturityDate: '2029-01-15',
        interestRatePct: 7.1,
        interestPayout: 'monthly',
        maturityHandling: 'credit_to_savings',
      }),
    ).toThrow(/bank account/)
  })

  it('persists investments across reloads', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    act(() => {
      store.addInvestment({
        type: 'fixed_deposit',
        name: 'Emergency Fund FD',
        currency: 'INR',
        principal: 4000,
        fundingAccountId: store.accounts[0].id,
        brokerAccountId: null,
        startDate: '2024-01-15',
        maturityDate: '2029-01-15',
        interestRatePct: 7.1,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('fixed_deposit')
    expect(raw).toContain('Emergency Fund FD')

    const reloaded = mount((s) => <InvestmentsPage store={s} />, { router: true })
    expect(reloaded.investments).toHaveLength(1)
    expect(reloaded.investments[0].name).toBe('Emergency Fund FD')
  })
})

describe('investments UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('gates the add form with a Still needed hint that clears when filled', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)

    fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fixed income' }))
    const addBtn = screen.getByRole('button', { name: 'Add investment' })
    expect(addBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(screen.getByText('The deposit name is required.')).toBeInTheDocument()
    expect(screen.getByText('The maturity date is required.')).toBeInTheDocument()

    const bankId = store.accounts.find((a) => a.accountType === 'savings')!.id
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Emergency Fund FD' },
    })
    fireEvent.change(screen.getByLabelText('Principal *'), {
      target: { value: '5000' },
    })
    fireEvent.change(screen.getByLabelText('Funded from (bank account) *'), {
      target: { value: bankId },
    })
    fireEvent.change(screen.getByLabelText('Interest rate % p.a. *'), {
      target: { value: '7.1' },
    })
    fireEvent.change(screen.getByLabelText('Maturity date *'), {
      target: { value: '2029-01-15' },
    })

    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(addBtn).toBeEnabled()
  })

  it('gates the edit modal until the maturity date is filled again', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    act(() => {
      store.addInvestment({
        type: 'fixed_deposit',
        name: 'Emergency Fund FD',
        currency: 'INR',
        principal: 5000,
        fundingAccountId: store.accounts[0].id,
        brokerAccountId: null,
        startDate: '2024-01-15',
        maturityDate: '2029-01-15',
        interestRatePct: 7.1,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Edit Emergency Fund FD' }))
    const saveBtn = screen.getByRole('button', { name: 'Save changes' })
    expect(saveBtn).toBeEnabled()

    fireEvent.change(screen.getByLabelText('Maturity date *'), {
      target: { value: '' },
    })
    expect(saveBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(screen.getByText('The maturity date is required.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Maturity date *'), {
      target: { value: '2030-01-15' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(saveBtn).toBeEnabled()
  })

  it('adds a fixed deposit from the InvestmentForm', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)

    openAndFill(store)
    // Interest payout mode and on-maturity handling are selectable.
    fireEvent.click(screen.getByRole('button', { name: 'Monthly' }))
    fireEvent.change(screen.getByLabelText('On maturity'), {
      target: { value: 'credit_to_savings' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))

    await waitFor(() => {
      expect(store.investments).toHaveLength(1)
    })
    const inv = store.investments[0] as FixedDepositInvestment
    expect(inv.type).toBe('fixed_deposit')
    if (inv.type !== 'fixed_deposit') throw new Error('expected an FD')
    expect(inv.name).toBe('Emergency Fund FD')
    expect(inv.principal).toBe(5000)
    expect(inv.fundingAccountId).toBe(bankId)
    expect(inv.interestPayout).toBe('monthly')
    expect(inv.maturityHandling).toBe('credit_to_savings')

    // The list and the bank balance both reflect the FD.
    expect(screen.getByText('Emergency Fund FD')).toBeInTheDocument()
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(5000)
  })

  it('deletes an FD and undoes the deletion', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFill(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Delete Emergency Fund FD' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(0))

    // The delete is undoable through the store API.
    act(() => store.undoDelete())
    await waitFor(() => expect(store.investments).toHaveLength(1))
  })

  it('shows the FD on the dashboard net worth', async () => {
    const store = mount((s) => <HomePage store={s} />, { router: true })
    const bankId = seedBank(store)
    act(() => {
      store.addInvestment({
        type: 'fixed_deposit',
        name: 'Emergency Fund FD',
        currency: 'INR',
        principal: 5000,
        fundingAccountId: bankId,
        brokerAccountId: null,
        startDate: '2024-01-15',
        maturityDate: '2029-01-15',
        interestRatePct: 7.1,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      })
    })

    // Net worth widget counts the investment; funding it left the total at
    // the opening balance.
    expect(store.netWorth).toBe(10_000)
    expect(
      screen.getByText(/1 investment/),
    ).toBeInTheDocument()
  })

  it('edits a fixed deposit from the holding card', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)
    act(() => {
      store.addInvestment({
        type: 'fixed_deposit',
        name: 'Emergency Fund FD',
        currency: 'INR',
        principal: 5000,
        fundingAccountId: bankId,
        brokerAccountId: null,
        startDate: '2024-01-15',
        maturityDate: '2029-01-15',
        interestRatePct: 7.1,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Edit Emergency Fund FD' }))
    fireEvent.change(screen.getByLabelText('Principal *'), {
      target: { value: '6000' },
    })
    fireEvent.change(screen.getByLabelText('Interest rate % p.a. *'), {
      target: { value: '7.5' },
    })
    fireEvent.change(screen.getByLabelText('Maturity date *'), {
      target: { value: '2030-01-15' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => {
      const inv = store.investments[0] as FixedDepositInvestment
      expect(inv.principal).toBe(6000)
      expect(inv.interestRatePct).toBe(7.5)
      expect(inv.maturityDate).toBe('2030-01-15')
      expect(inv.name).toBe('Emergency Fund FD')
    })
    // Net worth is unchanged: the edit moved no money.
    expect(store.netWorth).toBe(10_000)
  })
})