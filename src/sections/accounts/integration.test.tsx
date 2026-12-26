// Integration tests for the Accounts section: the add-account form's
// "Still needed" hint on its gated primary button, the category-aware form
// labels, the balance-correction flow with its toast undo, and the link to
// the Debts section.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../../core/useStore'
import { UndoToast } from '../../ui/UndoToast'
import { AccountsPage } from './AccountsPage'
import type { StoreApi } from '../../core/useStore'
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

// The toast must see the same store instance the page uses; UndoToast is
// rendered app-wide from App, so this host renders both together.
const mountWithToast = () => {
  let store!: StoreApi
  const ToastHost = () => {
    const s = useStore()
    store = s
    return (
      <>
        <AccountsPage store={s} />
        <UndoToast store={s} />
      </>
    )
  }
  render(
    <MemoryRouter>
      <ToastHost />
    </MemoryRouter>,
  )
  return store
}

describe('add account form hints', () => {
  beforeEach(() => localStorage.clear())

  it('gates the Add account button with the missing name until it is filled', () => {
    mount((s) => <AccountsPage store={s} />)

    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    const addBtn = screen.getByRole('button', { name: 'Add account' })

    // Gated: the hint names exactly what is missing.
    expect(addBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText('Account name is required.'),
    ).toBeInTheDocument()

    // Typing a name clears the hint and enables the button.
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Bank Account 2' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(addBtn).toBeEnabled()
  })
})

describe('category-aware form labels', () => {
  beforeEach(() => localStorage.clear())

  it('swaps the labels and the gating reason when the kind changes', () => {
    mount((s) => <AccountsPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))

    // Default (savings): the original copy.
    expect(screen.getByLabelText('Account name *')).toBeInTheDocument()
    expect(screen.getByText('Account name is required.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Credit card' }))
    expect(screen.getByLabelText('Card name *')).toBeInTheDocument()
    expect(screen.getByLabelText('Issuer')).toBeInTheDocument()
    expect(screen.queryByLabelText('Account name *')).not.toBeInTheDocument()
    expect(screen.getByText('Card name is required.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Stock broker' }))
    expect(screen.getByLabelText('Broker name *')).toBeInTheDocument()
    expect(screen.getByLabelText('Broker', { exact: true })).toBeInTheDocument()
    expect(screen.getByText('Broker name is required.')).toBeInTheDocument()
  })

  it('keeps entered values when the kind changes mid-typing', () => {
    mount((s) => <AccountsPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'My card' },
    })
    fireEvent.change(screen.getByLabelText('Bank'), {
      target: { value: 'ICICI' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Credit card' }))
    // The values survived the label swap under the new labels.
    expect(screen.getByLabelText('Card name *')).toHaveValue('My card')
    expect(screen.getByLabelText('Issuer')).toHaveValue('ICICI')
  })
})

describe('balance correction', () => {
  beforeEach(() => localStorage.clear())

  const addAccount = (store: StoreApi, name = 'Test Bank') =>
    store.addAccount({
      name,
      bank: 'Bank',
      currency: 'INR',
      openingBalance: 1000,
    })

  it('records a correction with its reason and shows it in the history', () => {
    const store = mountWithToast()
    act(() => addAccount(store))

    // Open the correction modal from the account item.
    fireEvent.click(
      screen.getByRole('button', { name: 'Correct balance of Test Bank' }),
    )
    const dialog = screen.getByRole('dialog', {
      name: 'Correct balance — Test Bank',
    })

    // Prefilled with the current derived balance; a zero adjustment is
    // refused with an explanation.
    const input = screen.getByLabelText('Correct balance *')
    expect(input).toHaveValue(1000)
    const saveBtn = within(dialog).getByRole('button', {
      name: 'Correct balance',
    })
    expect(saveBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText(
        'The balance already matches — enter a different amount to record a correction.',
      ),
    ).toBeInTheDocument()

    // Enter a different figure and a reason, then save.
    fireEvent.change(input, { target: { value: '1200' } })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(saveBtn).toBeEnabled()
    fireEvent.change(screen.getByLabelText('Reason (optional)'), {
      target: { value: 'Untracked interest credit' },
    })
    fireEvent.click(saveBtn)

    // The dialog closed, the toast confirms, and the balance updated.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Balance corrected')).toBeInTheDocument()
    expect(screen.getByText('₹1,200.00')).toBeInTheDocument()
    expect(screen.getByText(/1 balance correction$/)).toBeInTheDocument()

    // The correction is an entry in the account's history, not a silent
    // overwrite: reopening shows old → new and the reason.
    fireEvent.click(
      screen.getByRole('button', { name: 'Correct balance of Test Bank' }),
    )
    expect(
      screen.getByText(
        /₹1,000\.00 → ₹1,200\.00 · Untracked interest credit/,
      ),
    ).toBeInTheDocument()
  })

  it('undoes a correction through the toast within its window', () => {
    const store = mountWithToast()
    act(() => addAccount(store))

    fireEvent.click(
      screen.getByRole('button', { name: 'Correct balance of Test Bank' }),
    )
    fireEvent.change(screen.getByLabelText('Correct balance *'), {
      target: { value: '800' },
    })
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Correct balance',
      }),
    )
    expect(screen.getByText('₹800.00')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByText('₹1,000.00')).toBeInTheDocument()
    expect(
      screen.queryByText(/1 balance correction/),
    ).not.toBeInTheDocument()
  })
})

describe('link to the debts section', () => {
  beforeEach(() => localStorage.clear())

  it('is absent when there are no credit cards and no debts', () => {
    const store = mount((s) => <AccountsPage store={s} />)
    act(() =>
      store.addAccount({
        name: 'Test Bank',
        bank: 'Bank',
        currency: 'INR',
        openingBalance: 0,
      }),
    )
    expect(
      screen.queryByRole('link', { name: 'View the Debts section' }),
    ).not.toBeInTheDocument()
    // The static hint sentence is still there.
    expect(
      screen.getByText(/Credit cards added from this page are not listed above/),
    ).toBeInTheDocument()
  })

  it('appears when a credit card is added', () => {
    const store = mount((s) => <AccountsPage store={s} />)
    act(() =>
      store.addAccount({
        name: 'Millennia Card',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 0,
        accountType: 'credit_card',
      }),
    )
    const link = screen.getByRole('link', { name: 'View the Debts section' })
    expect(link).toBeInTheDocument()
    expect(link).toHaveAttribute('href', '/investments')
  })

  it('appears when only a tracked debt exists', () => {
    const store = mount((s) => <AccountsPage store={s} />)
    act(() =>
      store.addDebt({
        name: 'Car loan',
        category: 'loan',
        currency: 'INR',
        originalAmount: 500000,
        startDate: '2024-01-01',
        emiAmount: null,
        notes: '',
      }),
    )
    expect(
      screen.getByRole('link', { name: 'View the Debts section' }),
    ).toBeInTheDocument()
  })
})