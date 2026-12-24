// Integration tests for the EPF / NPS retirement schemes: creating a scheme
// from the InvestmentForm (no maturity date, net worth unchanged), deleting
// it with undo, and persistence across reloads.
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
  EpfInvestment,
} from '../../../sections/investments/retirement/types'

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
    scheme = 'EPF',
    name = 'My EPF',
    principal = '12000',
    startDate = '2020-04-01',
  }: {
    scheme?: 'EPF' | 'NPS'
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
    target: { value: '8.25' },
  })
  fireEvent.change(screen.getByLabelText('Start date *'), {
    target: { value: startDate },
  })
}

describe('retirement scheme store flow', () => {
  beforeEach(() => localStorage.clear())

  it('funding an EPF deducts from the bank and leaves net worth intact', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    act(() => {
      store.addRetirementInvestment({
        type: 'epf',
        name: 'My EPF',
        currency: 'INR',
        principal: 5000,
        fundingAccountId: bankId,
        startDate: '2020-04-01',
        interestRatePct: 8.25,
      })
    })

    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(5000)
    // The move itself keeps net worth intact.
    expect(store.netWorth).toBe(10_000)
    const inv = store.investments[0] as EpfInvestment
    expect(inv.type).toBe('epf')
    // No maturity is derived for retirement schemes.
    expect('maturityDate' in inv).toBe(false)
  })

  it('constructs an NPS with no maturity date', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    act(() => {
      store.addRetirementInvestment({
        type: 'nps',
        name: 'My NPS',
        currency: 'INR',
        principal: 2000,
        fundingAccountId: bankId,
        startDate: '2021-06-01',
        interestRatePct: 7.1,
      })
    })

    const inv = store.investments[0]
    expect(inv.type).toBe('nps')
    if (inv.type !== 'nps') throw new Error('expected an NPS')
    expect(inv.principal).toBe(2000)
    expect('maturityDate' in inv).toBe(false)
    expect(inv.interestRatePct).toBe(7.1)
  })

  it('rejects a scheme with a non-positive principal', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    expect(() =>
      store.addRetirementInvestment({
        type: 'epf',
        name: 'Bad EPF',
        currency: 'INR',
        principal: 0,
        fundingAccountId: bankId,
        startDate: '2020-04-01',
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
      store.addRetirementInvestment({
        type: 'nps',
        name: 'Bad NPS',
        currency: 'INR',
        principal: 1000,
        fundingAccountId: cardId,
        startDate: '2021-06-01',
        interestRatePct: 7.1,
      }),
    ).toThrow(/bank account/)
  })

  it('persists retirement investments across reloads', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    act(() => {
      store.addRetirementInvestment({
        type: 'nps',
        name: 'My NPS',
        currency: 'INR',
        principal: 3000,
        fundingAccountId: store.accounts[0].id,
        startDate: '2021-06-01',
        interestRatePct: 7.1,
      })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('"nps"')
    expect(raw).toContain('My NPS')

    const reloaded = mount((s) => <InvestmentsPage store={s} />, { router: true })
    expect(reloaded.investments).toHaveLength(1)
    expect(reloaded.investments[0].type).toBe('nps')
  })
})

describe('retirement schemes UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('adds an EPF from the InvestmentForm', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)

    openAndFillScheme(store)
    // A scheme has no maturity date, broker account or payout options.
    expect(screen.queryByLabelText('Maturity date *')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Broker account (optional)')).not.toBeInTheDocument()
    expect(screen.queryByText('Interest payout')).not.toBeInTheDocument()
    // The form says no maturity is derived, unlike the lock-in schemes.
    expect(
      screen.getByText(/EPF has no derived maturity date/),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))

    await waitFor(() => {
      expect(store.investments).toHaveLength(1)
    })
    const inv = store.investments[0] as EpfInvestment
    expect(inv.name).toBe('My EPF')
    expect(inv.principal).toBe(12_000)
    expect(inv.fundingAccountId).toBe(bankId)

    // The list and the bank balance both reflect the scheme.
    expect(screen.getByText('My EPF')).toBeInTheDocument()
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(-2000)
  })

  it('adds an NPS from the InvestmentForm', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)

    openAndFillScheme(store, {
      scheme: 'NPS',
      name: 'My NPS',
      principal: '2000',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))

    await waitFor(() => {
      expect(store.investments).toHaveLength(1)
    })
    const inv = store.investments[0]
    if (inv.type !== 'nps') throw new Error('expected an NPS')
    expect(screen.getByText('My NPS')).toBeInTheDocument()
  })

  it('shows the scheme and its funding on the holding card', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillScheme(store)
    fireEvent.change(screen.getByLabelText('Interest rate % p.a. *'), {
      target: { value: '8.25' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    expect(
      screen.getByText('funded from Bank Account 2 · INR'),
    ).toBeInTheDocument()
    expect(screen.getByText(/8.25% p.a. · no maturity date/)).toBeInTheDocument()
  })

  it('deletes a scheme and undoes the deletion', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillScheme(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Delete My EPF' }))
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
    expect(accountBalance(bank, store.actions, store.investments)).toBe(-2000)

    fireEvent.click(screen.getByRole('button', { name: 'Delete My EPF' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(0))

    // Deleting puts the money back, as the confirmation copy promises.
    expect(accountBalance(bank, store.actions, store.investments)).toBe(10_000)
  })
})
describe('retirement scheme edit flow', () => {
  beforeEach(() => localStorage.clear())

  it('edits an EPF from its card and keeps its identity', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)
    openAndFillScheme(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))
    const invId = store.investments[0].id

    fireEvent.click(screen.getByRole('button', { name: 'Edit My EPF' }))
    // The modal is prefilled with the scheme's current values.
    expect(screen.getByLabelText('Name *')).toHaveValue('My EPF')
    expect(screen.getByLabelText('Principal *')).toHaveValue(12000)
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Renamed EPF' },
    })
    fireEvent.change(screen.getByLabelText('Principal *'), {
      target: { value: '15000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull(),
    )
    const inv = store.investments[0] as EpfInvestment
    expect(inv.id).toBe(invId)
    expect(inv.type).toBe('epf')
    expect(inv.currency).toBe('INR')
    expect(inv.name).toBe('Renamed EPF')
    expect(inv.principal).toBe(15_000)
    expect(screen.getByText('Renamed EPF')).toBeInTheDocument()
    expect(bankId).toBeTruthy()
  })

  it('gates the edit modal with a Still needed hint that clears when filled', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillScheme(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Edit My EPF' }))
    const saveBtn = screen.getByRole('button', { name: 'Save changes' })
    expect(saveBtn).toBeEnabled()

    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: '' },
    })
    expect(saveBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(screen.getByText('The scheme name is required.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'My EPF' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(saveBtn).toBeEnabled()
  })
})
