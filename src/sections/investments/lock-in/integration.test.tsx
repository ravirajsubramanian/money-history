// Integration tests for the PPF / SSY investment types: creating a scheme
// from the InvestmentForm (maturity derived from the lock-in, net worth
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
import type { StoreApi } from '../../../core/useStore'
import type { ReactNode } from 'react'
import type {
  PpfInvestment,
} from '../../../sections/investments/lock-in/types'
import { LOCK_IN_YEARS } from '../../../config'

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
      openingBalance: 10_000,
    }).id
  })
  return bankId
}

// Opens the Add Investment modal, picks the scheme kind and fills in the
// fields the kind needs.
const openAndFillScheme = (
  store: StoreApi,
  {
    scheme = 'PPF',
    name = 'My PPF',
    principal = '1500',
    startDate = '2024-01-15',
  }: {
    scheme?: 'PPF' | 'SSY'
    name?: string
    principal?: string
    startDate?: string
  } = {},
) => {
  const bankId = store.accounts.find((a) => a.accountType === 'savings')!.id
  fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
  fireEvent.click(screen.getByRole('button', { name: 'Fixed income' }))
  fireEvent.click(screen.getByRole('button', { name: scheme }))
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
  fireEvent.change(screen.getByLabelText('Start date *'), {
    target: { value: startDate },
  })
}

describe('lock-in investment store flow', () => {
  beforeEach(() => localStorage.clear())

  it('funding a PPF deducts from the bank and leaves net worth intact', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    act(() => {
      store.addLockInInvestment({
        type: 'ppf',
        name: 'My PPF',
        currency: 'INR',
        principal: 5000,
        fundingAccountId: bankId,
        startDate: '2024-01-15',
        interestRatePct: 7.1,
      })
    })

    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(5000)
    // The move itself keeps net worth intact.
    expect(store.netWorth).toBe(10_000)
    const inv = store.investments[0] as PpfInvestment
    expect(inv.type).toBe('ppf')
    // Maturity is derived: 15 years after the start.
    expect(inv.maturityDate).toBe('2039-01-15')
  })

  it('an SSY matures 21 years after its start', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    act(() => {
      store.addLockInInvestment({
        type: 'ssy',
        name: 'Daughter SSY',
        currency: 'INR',
        principal: 2000,
        fundingAccountId: bankId,
        startDate: '2024-04-01',
        interestRatePct: 7.1,
      })
    })

    const inv = store.investments[0]
    expect(inv.type).toBe('ssy')
    if (inv.type !== 'ssy') throw new Error('expected an SSY')
    expect(inv.maturityDate).toBe('2045-04-01')
  })

  it('rejects a scheme with a non-positive principal', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    expect(() =>
      store.addLockInInvestment({
        type: 'ppf',
        name: 'Bad PPF',
        currency: 'INR',
        principal: 0,
        fundingAccountId: bankId,
        startDate: '2024-01-15',
        interestRatePct: 7.1,
      }),
    ).toThrow(/greater than zero/)
  })

  it('rejects funding a scheme from a credit card', () => {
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
      store.addLockInInvestment({
        type: 'ssy',
        name: 'Bad SSY',
        currency: 'INR',
        principal: 1000,
        fundingAccountId: cardId,
        startDate: '2024-01-15',
        interestRatePct: 7.1,
      }),
    ).toThrow(/bank account/)
  })

  it('persists lock-in investments across reloads', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    act(() => {
      store.addLockInInvestment({
        type: 'ppf',
        name: 'My PPF',
        currency: 'INR',
        principal: 1500,
        fundingAccountId: store.accounts[0].id,
        startDate: '2024-01-15',
        interestRatePct: 7.1,
      })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('"ppf"')
    expect(raw).toContain('My PPF')

    const reloaded = mount((s) => <InvestmentsPage store={s} />, { router: true })
    expect(reloaded.investments).toHaveLength(1)
    expect(reloaded.investments[0].type).toBe('ppf')
  })
})

describe('lock-in investments UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('adds a PPF from the InvestmentForm', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)

    openAndFillScheme(store)
    // A scheme has no maturity date, broker account or payout options.
    expect(screen.queryByLabelText('Maturity date *')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Broker account (optional)')).not.toBeInTheDocument()
    expect(screen.queryByText('Interest payout')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))

    await waitFor(() => {
      expect(store.investments).toHaveLength(1)
    })
    const inv = store.investments[0]
    if (inv.type !== 'ppf') throw new Error('expected a PPF')
    expect(inv.name).toBe('My PPF')
    expect(inv.principal).toBe(1500)
    expect(inv.fundingAccountId).toBe(bankId)
    expect(inv.maturityDate).toBe('2039-01-15')

    // The list and the bank balance both reflect the scheme.
    expect(screen.getByText('My PPF')).toBeInTheDocument()
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(8500)
  })

  it('adds an SSY from the InvestmentForm', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)

    openAndFillScheme(store, {
      scheme: 'SSY',
      name: 'Daughter SSY',
      principal: '2000',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))

    await waitFor(() => {
      expect(store.investments).toHaveLength(1)
    })
    const inv = store.investments[0]
    if (inv.type !== 'ssy') throw new Error('expected an SSY')
    expect(inv.maturityDate).toBe('2045-01-15')
    expect(screen.getByText('Daughter SSY')).toBeInTheDocument()
  })

  it('shows the lock-in term and maturity on the holding card', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillScheme(store)
    fireEvent.change(screen.getByLabelText('Interest rate % p.a. *'), {
      target: { value: '7.1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    expect(screen.getByText('15-year lock-in · funded from Bank Account 2 · INR')).toBeInTheDocument()
    expect(screen.getByText(/7.1% p.a. · matures/)).toBeInTheDocument()
  })

  it('deletes a scheme and undoes the deletion', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillScheme(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Delete My PPF' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(0))

    // The delete is undoable through the store API.
    act(() => store.undoDelete())
    await waitFor(() => expect(store.investments).toHaveLength(1))
  })

  it('returns the principal to the bank when a scheme is deleted', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)
    openAndFillScheme(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    // While the scheme exists, its principal is out of the bank.
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(8500)

    fireEvent.click(screen.getByRole('button', { name: 'Delete My PPF' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(0))

    // Deleting puts the money back, as the confirmation copy promises.
    expect(accountBalance(bank, store.actions, store.investments)).toBe(10_000)
  })
})

describe('lock-in scheme edit flow', () => {
  beforeEach(() => localStorage.clear())

  it('edits a PPF from its card and re-derives the maturity date', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillScheme(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))
    const invId = store.investments[0].id

    fireEvent.click(screen.getByRole('button', { name: 'Edit My PPF' }))
    expect(screen.getByLabelText('Name *')).toHaveValue('My PPF')
    expect(screen.getByLabelText('Principal *')).toHaveValue(1500)
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Renamed PPF' },
    })
    fireEvent.change(screen.getByLabelText('Start date *'), {
      target: { value: '2024-02-01' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull(),
    )
    const inv = store.investments[0]
    if (inv.type !== 'ppf') throw new Error('expected a PPF')
    expect(inv.id).toBe(invId)
    expect(inv.name).toBe('Renamed PPF')
    // The maturity date follows the edited start date + the lock-in.
    expect(inv.maturityDate).toBe(
      `${2024 + LOCK_IN_YEARS.ppf}-02-01`,
    )
    expect(screen.getByText('Renamed PPF')).toBeInTheDocument()
  })

  it('gates the edit modal with a Still needed hint that clears when filled', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillScheme(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Edit My PPF' }))
    const saveBtn = screen.getByRole('button', { name: 'Save changes' })
    expect(saveBtn).toBeEnabled()

    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: '' },
    })
    expect(saveBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(screen.getByText('The scheme name is required.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'My PPF' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(saveBtn).toBeEnabled()
  })
})
