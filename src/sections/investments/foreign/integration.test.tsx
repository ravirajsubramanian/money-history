// Integration tests for the RSU and foreign-investment flow (#27): adding a
// holding from the investment form (with a manually entered value and
// currency), editing its value, deleting it with undo, and persistence
// across reloads.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import  { useStore } from '../../../core/useStore'
import  { InvestmentsPage } from '../../../sections/investments/InvestmentsPage'
import  { AccountsPage } from '../../../sections/accounts/AccountsPage'
import  { HomePage } from '../../../sections/dashboard/HomePage'
import type { StoreApi } from '../../../core/useStore'
import type { ReactNode } from 'react'

const mount = (Page: (s: StoreApi) => ReactNode) => {
  let store!: StoreApi
  const inner = (
    <Provider onReady={(s) => { store = s }} Page={Page} />
  )
  render(<MemoryRouter>{inner}</MemoryRouter>)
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

// Opens the Add Investment form, picks the foreign holding kind and fills in
// the required fields.
const openAndFill = (
  {
    kind = 'RSU',
    name = 'Acme RSUs',
    currency = 'USD',
    value = '12500',
  }: {
    kind?: string
    name?: string
    currency?: string
    value?: string
  } = {},
) => {
  fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
  fireEvent.click(screen.getByRole('button', { name: 'Equity' }))
  fireEvent.click(screen.getByRole('button', { name: kind }))
  fireEvent.change(screen.getByLabelText('Name *'), {
    target: { value: name },
  })
  fireEvent.change(screen.getByLabelText('Currency *'), {
    target: { value: currency },
  })
  fireEvent.change(screen.getByLabelText('Current value *'), {
    target: { value },
  })
}

describe('foreign-holding store flow', () => {
  beforeEach(() => localStorage.clear())

  it('adds a holding whose entered value counts towards net worth', () => {
    const store = mount(() => null)

    act(() => {
      store.addForeignHolding({
        type: 'rsu',
        name: 'Acme RSUs',
        currency: 'USD',
        currentValue: 12_500,
      })
    })

    expect(store.investments).toHaveLength(1)
    expect(store.netWorth).toBe(12_500)
  })

  it('rejects a holding with a non-positive value', () => {
    const store = mount(() => null)

    expect(() =>
      store.addForeignHolding({
        type: 'foreign_investment',
        name: 'Bad holding',
        currency: 'USD',
        currentValue: 0,
      }),
    ).toThrow(/greater than zero/)
  })

  it('rejects an unsupported currency', () => {
    const store = mount(() => null)

    expect(() =>
      store.addForeignHolding({
        type: 'rsu',
        name: 'Bad currency',
        currency: 'CHF',
        currentValue: 100,
      }),
    ).toThrow(/Currency must be one of/)
  })

  it('updates the value only when the user edits it', () => {
    const store = mount(() => null)
    act(() => {
      store.addForeignHolding({
        type: 'rsu',
        name: 'Acme RSUs',
        currency: 'USD',
        currentValue: 12_500,
      })
    })
    const invId = store.investments[0].id

    act(() => store.updateForeignHoldingValue(invId, 20_000))
    expect(store.error).toBeNull()
    expect(store.netWorth).toBe(20_000)
    const inv = store.investments[0]
    expect(inv.type === 'rsu' && inv.currency).toBe('USD')
  })
})

describe('foreign-holding UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('gates the add form with a Still needed hint that clears when filled', () => {
    mount((s) => <InvestmentsPage store={s} />)

    fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Equity' }))
    fireEvent.click(screen.getByRole('button', { name: 'RSU' }))
    const addBtn = screen.getByRole('button', { name: 'Add investment' })
    expect(addBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(screen.getByText('The holding name is required.')).toBeInTheDocument()
    expect(
      screen.getByText('Enter the current value as a number.'),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Acme RSUs' },
    })
    fireEvent.change(screen.getByLabelText('Current value *'), {
      target: { value: '12500' },
    })

    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(addBtn).toBeEnabled()
  })

  it('adds an RSU holding from the InvestmentForm', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />)

    openAndFill()
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))

    await waitFor(() => expect(store.investments).toHaveLength(1))
    const inv = store.investments[0]
    expect(inv.type).toBe('rsu')
    expect(inv.name).toBe('Acme RSUs')
    expect(inv.currency).toBe('USD')

    // The list shows the holding, its badge, currency and value.
    expect(screen.getByText('Acme RSUs')).toBeInTheDocument()
    expect(screen.getByText('RSU')).toBeInTheDocument()
    expect(screen.getByText('Manually valued · USD')).toBeInTheDocument()
  })

  it('adds a foreign investment in EUR from the InvestmentForm', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />)

    openAndFill({
      kind: 'Foreign investment',
      name: 'Vanguard ETF',
      currency: 'EUR',
      value: '8000',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))

    await waitFor(() => expect(store.investments).toHaveLength(1))
    const inv = store.investments[0]
    expect(inv.type).toBe('foreign_investment')
    expect(inv.currency).toBe('EUR')
    expect(screen.getByText('Foreign investment')).toBeInTheDocument()
  })

  it('edits the value from the Update value modal', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />)

    openAndFill()
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(
      screen.getByRole('button', { name: 'Update value of Acme RSUs' }),
    )
    fireEvent.change(screen.getByLabelText('Current value *'), {
      target: { value: '20000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Update value' }))

    await waitFor(() => {
      const inv = store.investments[0]
      expect(inv.type === 'rsu' && inv.currentValue).toBe(20_000)
    })
  })

  it('gates the Update value modal and explains what is still needed', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />)

    openAndFill()
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(
      screen.getByRole('button', { name: 'Update value of Acme RSUs' }),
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
      target: { value: '20000' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(updateBtn).toBeEnabled()
  })

  it('deletes a holding and undoes the deletion', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />)

    openAndFill()
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Delete Acme RSUs' }))
    // The confirmation copy names the manually entered value (the sentence
    // is one <p> split across text nodes, so match on the paragraph's text).
    expect(
      screen.getByText((_content, el) =>
        el?.tagName === 'P' &&
        (el.textContent ?? '').startsWith(
          'The holding and its manually entered value will be removed.',
        ),
      ),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(0))

    // The delete is undoable through the store API.
    act(() => store.undoDelete())
    await waitFor(() => expect(store.investments).toHaveLength(1))
  })

  it('does not block deleting an account because of a foreign holding', () => {
    const store = mount((s) => <AccountsPage store={s} />)

    act(() => {
      store.addAccount({
        name: 'Bank Account 2',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 1000,
      })
    })
    act(() => {
      store.addForeignHolding({
        type: 'rsu',
        name: 'Acme RSUs',
        currency: 'USD',
        currentValue: 12_500,
      })
    })

    // A foreign holding never names an account, so the Delete button is
    // still offered (a funded kind would show "Linked — cannot delete").
    expect(
      screen.getByRole('button', { name: 'Delete Bank Account 2' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Linked — cannot delete'),
    ).not.toBeInTheDocument()
  })

  it('discloses on the net-worth widget that foreign values are not converted', async () => {
    const store = mount((s) => <HomePage store={s} />)

    act(() => {
      store.addAccount({
        name: 'Bank Account 2',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 1000,
      })
    })
    act(() => {
      store.addForeignHolding({
        type: 'rsu',
        name: 'Acme RSUs',
        currency: 'USD',
        currentValue: 12_500,
      })
    })

    await waitFor(() => {
      expect(
        screen.getByText(
          'Includes foreign-currency holdings counted as entered — no conversion.',
        ),
      ).toBeInTheDocument()
    })
  })

  it('persists foreign holdings across reloads', () => {
    const store = mount((s) => <InvestmentsPage store={s} />)
    act(() => {
      store.addForeignHolding({
        type: 'foreign_investment',
        name: 'Vanguard ETF',
        currency: 'EUR',
        currentValue: 8_000,
      })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('foreign_investment')
    expect(raw).toContain('Vanguard ETF')
    expect(raw).toContain('EUR')

    const reloaded = mount((s) => <InvestmentsPage store={s} />)
    expect(reloaded.investments).toHaveLength(1)
    const inv = reloaded.investments[0]
    expect(inv.type).toBe('foreign_investment')
    expect(inv.name).toBe('Vanguard ETF')
  })
})