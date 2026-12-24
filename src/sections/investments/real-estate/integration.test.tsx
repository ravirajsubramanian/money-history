// Integration tests for the real-estate investment flow: adding a property
// from the UI (with and without a funding account), editing its value,
// deleting it with undo, and persistence across reloads.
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
import  { formatCurrency } from '../../../shared/format'
import type { StoreApi } from '../../../core/useStore'
import type { ReactNode } from 'react'
import type {
  RealEstateInvestment,
} from '../../../sections/investments/real-estate/types'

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

const seedBank = (store: StoreApi) =>
  act(() => {
    store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 10_000_000,
    })
  })

// Opens the Add Real Estate form and fills in the required fields.
const openAndFill = (
  store: StoreApi,
  {
    name = 'Apartment at Whitefield',
    price = '4500000',
    fund = true,
  }: { name?: string; price?: string; fund?: boolean } = {},
) => {
  fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
  fireEvent.click(screen.getByRole('button', { name: 'Real estate' }))
  fireEvent.change(screen.getByLabelText('Name *'), {
    target: { value: name },
  })
  fireEvent.change(screen.getByLabelText('Purchase price *'), {
    target: { value: price },
  })
  if (fund) {
    const bankId = store.accounts.find((a) => a.accountType === 'savings')!.id
    fireEvent.change(screen.getByLabelText('Funded from (bank account)'), {
      target: { value: bankId },
    })
  }
}

describe('real-estate store flow', () => {
  beforeEach(() => localStorage.clear())

  it('a purchase funded from the bank leaves net worth intact', () => {
    const store = mount(() => null)
    seedBank(store)
    const bankId = store.accounts[0].id

    act(() => {
      store.addRealEstate({
        name: 'Apartment at Whitefield',
        currency: 'INR',
        yieldsIncome: true,
        location: 'Bengaluru',
        purchasePrice: 4_500_000,
        purchaseDate: '2020-06-15',
        fundingAccountId: bankId,
        notes: '',
      })
    })

    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(
      10_000_000 - 4_500_000,
    )
    // The move itself keeps net worth intact.
    expect(store.netWorth).toBe(10_000_000)
  })

  it('a purchase with no transaction adds the buying value to net worth', () => {
    const store = mount(() => null)
    act(() => {
      store.addAccount({
        name: 'Bank Account 2',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 10_000,
      })
    })

    act(() => {
      store.addRealEstate({
        name: 'Old plot',
        currency: 'INR',
        yieldsIncome: false,
        location: 'Mysuru',
        purchasePrice: 800_000,
        purchaseDate: '2010-01-10',
        fundingAccountId: null,
        notes: '',
      })
    })

    expect(store.netWorth).toBe(10_000 + 800_000)
  })

  it('rejects a property with a non-positive purchase price', () => {
    const store = mount(() => null)
    seedBank(store)

    expect(() =>
      store.addRealEstate({
        name: 'Bad property',
        currency: 'INR',
        yieldsIncome: false,
        location: '',
        purchasePrice: 0,
        purchaseDate: '2020-06-15',
        fundingAccountId: store.accounts[0].id,
        notes: '',
      }),
    ).toThrow(/greater than zero/)
  })

  it('updates the value only when the user edits it', () => {
    const store = mount(() => null)
    seedBank(store)
    act(() => {
      store.addRealEstate({
        name: 'Apartment',
        currency: 'INR',
        yieldsIncome: true,
        location: 'Bengaluru',
        purchasePrice: 4_500_000,
        purchaseDate: '2020-06-15',
        fundingAccountId: store.accounts[0].id,
        notes: '',
      })
    })
    const invId = store.investments[0].id
    expect(store.netWorth).toBe(10_000_000)

    act(() => store.updateRealEstateValue(invId, 5_200_000))
    expect(store.error).toBeNull()
    expect(store.netWorth).toBe(10_000_000 + 700_000)

    // The bank balance is driven by the purchase price, not the edited value.
    const bank = store.accounts[0]
    expect(accountBalance(bank, store.actions, store.investments)).toBe(
      10_000_000 - 4_500_000,
    )
  })

  it('shows funded purchases on the dashboard, unfunded ones leave it alone', async () => {
    const store = mount((s) => <HomePage store={s} />, { router: true })
    seedBank(store)
    const bankId = store.accounts[0].id

    // A funded purchase reduces the displayed bank balance.
    act(() => {
      store.addRealEstate({
        name: 'Apartment',
        currency: 'INR',
        yieldsIncome: false,
        location: '',
        purchasePrice: 4_500_000,
        purchaseDate: '2020-06-15',
        fundingAccountId: bankId,
        notes: '',
      })
    })
    await waitFor(() => {
      expect(screen.getAllByText(formatCurrency(5_500_000)).length).toBeGreaterThan(0)
    })

    // An unfunded property does not touch the bank balance.
    act(() => {
      store.addRealEstate({
        name: 'Old plot',
        currency: 'INR',
        yieldsIncome: false,
        location: '',
        purchasePrice: 800_000,
        purchaseDate: '2010-01-10',
        fundingAccountId: null,
        notes: '',
      })
    })
    await waitFor(() => {
      expect(screen.getAllByText(formatCurrency(5_500_000)).length).toBeGreaterThan(0)
    })
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(5_500_000)
  })
})

describe('real-estate UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('gates the add form with a Still needed hint that clears when filled', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)

    fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Real estate' }))
    const addBtn = screen.getByRole('button', { name: 'Add property' })
    expect(addBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(screen.getByText('The property name is required.')).toBeInTheDocument()
    expect(
      screen.getByText('Enter the purchase price as a number.'),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Apartment at Whitefield' },
    })
    fireEvent.change(screen.getByLabelText('Purchase price *'), {
      target: { value: '4500000' },
    })

    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(addBtn).toBeEnabled()
  })

  it('adds a property from the add-investment flow', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)

    openAndFill(store)
    fireEvent.change(screen.getByLabelText('Location'), {
      target: { value: 'Bengaluru' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add property' }))

    await waitFor(() => expect(store.investments).toHaveLength(1))
    const inv = store.investments[0] as RealEstateInvestment
    expect(inv.type).toBe('real_estate')
    if (inv.type !== 'real_estate') throw new Error('expected real estate')
    expect(inv.name).toBe('Apartment at Whitefield')
    expect(inv.purchasePrice).toBe(4_500_000)
    expect(inv.currentValue).toBe(4_500_000)

    // The list shows the property and its value.
    expect(
      screen.getByText('Apartment at Whitefield'),
    ).toBeInTheDocument()
    expect(screen.getByText('Real estate')).toBeInTheDocument()
    const bank = store.accounts[0]
    expect(accountBalance(bank, store.actions, store.investments)).toBe(
      10_000_000 - 4_500_000,
    )
  })

  it('edits the value from the Update value modal', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFill(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add property' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(
      screen.getByRole('button', { name: 'Update value of Apartment at Whitefield' }),
    )
    fireEvent.change(screen.getByLabelText('Current value *'), {
      target: { value: '5200000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Update value' }))

    await waitFor(() => {
      const inv = store.investments[0]
      expect(inv.type === 'real_estate' && inv.currentValue).toBe(5_200_000)
    })
  })

  it('gates the Update value modal and explains what is still needed', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFill(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add property' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(
      screen.getByRole('button', { name: 'Update value of Apartment at Whitefield' }),
    )
    // A negative value is wrong: the reason names the rule and the save
    // stays gated.
    const updateBtn = screen.getByRole('button', { name: 'Update value' })
    fireEvent.change(screen.getByLabelText('Current value *'), {
      target: { value: '-1' },
    })
    expect(updateBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText('The current value must be zero or greater.'),
    ).toBeInTheDocument()

    // A non-numeric entry is missing instead.
    fireEvent.change(screen.getByLabelText('Current value *'), {
      target: { value: '' },
    })
    expect(
      screen.getByText('Enter the current value as a number.'),
    ).toBeInTheDocument()

    // A valid value clears the hint and re-enables the save.
    fireEvent.change(screen.getByLabelText('Current value *'), {
      target: { value: '5200000' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(updateBtn).toBeEnabled()
  })

  it('deletes a property and undoes the deletion', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFill(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add property' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(
      screen.getByRole('button', { name: 'Delete Apartment at Whitefield' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(0))

    // The delete is undoable through the store API.
    act(() => store.undoDelete())
    await waitFor(() => expect(store.investments).toHaveLength(1))
  })

  it('persists real-estate holdings across reloads', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    act(() => {
      store.addRealEstate({
        name: 'Apartment at Whitefield',
        currency: 'INR',
        yieldsIncome: true,
        location: 'Bengaluru',
        purchasePrice: 4_500_000,
        purchaseDate: '2020-06-15',
        fundingAccountId: store.accounts[0].id,
        notes: 'Society: Sunrise',
      })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('real_estate')
    expect(raw).toContain('Apartment at Whitefield')

    const reloaded = mount((s) => <InvestmentsPage store={s} />, { router: true })
    expect(reloaded.investments).toHaveLength(1)
    const inv = reloaded.investments[0]
    expect(inv.type).toBe('real_estate')
    expect(inv.name).toBe('Apartment at Whitefield')
  })
})