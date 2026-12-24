// Integration tests for external payees: recording a payment from a bank
// account or credit card, seeing it in the cash-flow history, and the
// recurring "mark as paid" flow.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../../core/useStore'
import { EXTERNAL_TARGET } from './logic'
import { accountBalance } from '../accounts/logic'
import { CashFlowPage } from './CashFlowPage'
import { HomePage } from '../dashboard/HomePage'
import type { StoreApi } from '../../core/useStore'
import type { ReactNode } from 'react'

const mount = (
  Page: (s: StoreApi) => ReactNode,
  { router = false }: { router?: boolean } = {},
) => {
  let store!: StoreApi
  const inner = <Provider onReady={(s) => { store = s }} Page={Page} />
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

const seedAccounts = (store: StoreApi) => {
  let bankId = ''
  let cardId = ''
  act(() => {
    bankId = store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 100_000,
    }).id
    cardId = store.addAccount({
      name: 'Amazon Pay ICICI',
      bank: 'ICICI',
      currency: 'INR',
      openingBalance: 0,
      accountType: 'credit_card',
    }).id
  })
  return { bankId, cardId }
}

// Records a payment straight through the store API, for tests that don't
// exercise the form UI.
const recordPaymentInStore = (
  store: StoreApi,
  {
    amount,
    payee,
    accountLabel = 'Bank Account 2',
    date = '2024-03-05',
  }: { amount: string; payee: string; accountLabel?: string; date?: string },
) => {
  const account = store.accounts.find((a) => a.name === accountLabel)!
  act(() => {
    store.addAction({
      type: 'payment',
      date,
      amount: parseFloat(amount),
      currency: 'INR',
      accountIdFrom: account.id,
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      payee,
      notes: '',
    })
  })
}

// Opens the Record Action form, switches to the payment type and fills it in.
const recordPayment = async (
  store: StoreApi,
  {
    amount,
    payee,
    accountLabel = 'Bank Account 2',
    date = '2024-03-05',
  }: { amount: string; payee: string; accountLabel?: string; date?: string },
) => {
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: /\+ Record Action/ }))
  })
  act(() => {
    fireEvent.click(
      screen.getByRole('button', { name: /Pay external payee/ }),
    )
  })
  act(() => {
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: date } })
    fireEvent.change(screen.getByLabelText(/Amount \*/), {
      target: { value: amount },
    })
    const from = screen.getByLabelText('Paid from') as HTMLSelectElement
    fireEvent.change(from, {
      target: {
        value:
          [...from.options].find((o) => o.textContent?.trim() === accountLabel)
            ?.value ?? '',
      },
    })
    fireEvent.change(screen.getByLabelText(/Payee \*/), {
      target: { value: payee },
    })
  })
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: /^Record$/ }))
  })
  await waitFor(() => {
    expect(store.actions).toHaveLength(1)
  })
}

describe('external payee payments', () => {
  beforeEach(() => localStorage.clear())

  it('records a payment that leaves the account and shows up in the history', async () => {
    const store = mount(() => null)
    const { bankId } = seedAccounts(store)

    recordPaymentInStore(store, { amount: '15000', payee: 'Landlord' })

    const action = store.actions[0]
    expect(action.type).toBe('payment')
    expect(action.payee).toBe('Landlord')
    expect(action.amount).toBe(15_000)
    expect(action.accountIdFrom).toBe(bankId)
    expect(action.accountIdTo).toBe('')

    // The money left the account: 100k opening − 15k rent.
    const account = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(account, store.actions, [])).toBe(85_000)
  })

  it('records a payment made from a credit card', async () => {
    const store = mount(() => null)
    const { cardId } = seedAccounts(store)

    recordPaymentInStore(store, {
      amount: '2000',
      payee: 'Society association',
      accountLabel: 'Amazon Pay ICICI',
    })

    const action = store.actions[0]
    expect(action.accountIdFrom).toBe(cardId)
    const card = store.accounts.find((a) => a.id === cardId)!
    expect(accountBalance(card, store.actions, [])).toBe(-2_000)
    // The 100k bank account is untouched; the card is now 2k in debt.
    expect(store.netWorth).toBe(98_000)
  })

  it('lists the payment in the cash-flow history for its month', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    seedAccounts(store)

    await recordPayment(store, {
      amount: '15000',
      payee: 'Landlord',
      date: '2024-03-05',
    })

    await waitFor(() => {
      expect(screen.getByText('March 2024')).toBeInTheDocument()
    })
    // Labelled with the payee, and shown as money going out.
    expect(screen.getByText('Paid Landlord')).toBeInTheDocument()
    expect(screen.getByText('−₹15,000.00')).toBeInTheDocument()
    expect(
      document.querySelector('.action-item.action-out'),
    ).not.toBeNull()
    // The month subtotal calls it out as paid.
    expect(screen.getByText(/Paid ₹15,000\.00/)).toBeInTheDocument()
  })

  it('filters the history down to payments only', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    const { bankId } = seedAccounts(store)

    await recordPayment(store, { amount: '15000', payee: 'Landlord' })
    act(() => {
      store.addAction({
        type: 'salary',
        date: '2024-03-01',
        amount: 50_000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: bankId,
        sourceLabel: 'Acme Corp',
        notes: '',
      })
    })
    await waitFor(() => {
      expect(screen.getAllByText('Acme Corp').length).toBeGreaterThan(0)
    })

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Payments' }))
    })

    await waitFor(() => {
      expect(screen.queryByText('Acme Corp')).toBeNull()
    })
    expect(screen.getByText('Paid Landlord')).toBeInTheDocument()
  })

  it('searches the history by payee name', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    seedAccounts(store)

    await recordPayment(store, { amount: '15000', payee: 'Landlord' })
    await waitFor(() => {
      expect(screen.getByText('Paid Landlord')).toBeInTheDocument()
    })

    act(() => {
      fireEvent.change(screen.getByLabelText('Search actions'), {
        target: { value: 'landlord' },
      })
    })
    await waitFor(() => {
      expect(screen.getByText('Paid Landlord')).toBeInTheDocument()
    })

    act(() => {
      fireEvent.change(screen.getByLabelText('Search actions'), {
        target: { value: 'nobody' },
      })
    })
    await waitFor(() => {
      expect(screen.queryByText('Paid Landlord')).toBeNull()
    })
  })

  it('sums payments on the dashboard month strip and in net worth', async () => {
    const store = mount((s) => <HomePage store={s} />)
    seedAccounts(store)

    // The dashboard strip only counts the current calendar month.
    const today = new Date().toISOString().slice(0, 10)
    recordPaymentInStore(store, {
      amount: '15000',
      payee: 'Landlord',
      date: today,
    })

    await waitFor(() => {
      expect(screen.getByText(/paid to external payees/)).toBeInTheDocument()
    })
    expect(store.netWorth).toBe(85_000)
    const strip = document.querySelector('.month-strip')
    expect(strip?.textContent).toContain('₹15,000.00 paid to external payees')
  })

  it('edits a payment action', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    seedAccounts(store)

    await recordPayment(store, { amount: '15000', payee: 'Landlord' })
    const editButton = () =>
      screen.getByRole('button', { name: 'Edit Paid Landlord' })
    await waitFor(() => {
      expect(editButton()).toBeInTheDocument()
    })

    act(() => {
      fireEvent.click(editButton())
    })
    act(() => {
      fireEvent.change(screen.getByLabelText(/Amount \*/), {
        target: { value: '16000' },
      })
      fireEvent.change(screen.getByLabelText(/Payee \*/), {
        target: { value: 'Landlord Ramesh' },
      })
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))
    })

    await waitFor(() => {
      expect(store.actions[0].amount).toBe(16_000)
    })
    expect(store.actions[0].payee).toBe('Landlord Ramesh')
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Edit Paid Landlord Ramesh' }),
      ).toBeInTheDocument()
    })
  })

  it('runs a recurring payment through the mark-as-paid flow', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    const { bankId } = seedAccounts(store)

    // Create a recurring rent template.
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Recurring template/ }))
    })
    act(() => {
      fireEvent.click(
        screen.getByRole('button', { name: /Pay external payee/ }),
      )
      fireEvent.change(screen.getByLabelText(/Recurring day of month/), {
        target: { value: '5' },
      })
      fireEvent.change(screen.getByLabelText(/Amount \*/), {
        target: { value: '15000' },
      })
      const from = screen.getByLabelText('Paid from') as HTMLSelectElement
      fireEvent.change(from, {
        target: {
          value:
            [...from.options].find((o) => o.textContent?.trim() === 'Bank Account 2')
              ?.value ?? '',
        },
      })
      fireEvent.change(screen.getByLabelText(/Payee \*/), {
        target: { value: 'Landlord' },
      })
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Create template/ }))
    })

    // A pending repeat appears for the viewed month, naming the payee.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mark Paid Landlord as paid' })).toBeInTheDocument()
    })
    expect(
      document.querySelector('.pending-item')?.textContent,
    ).toContain('Bank Account 2 → Landlord')

    // Mark it paid: the action is recorded and the balance drops.
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Mark Paid Landlord as paid' }))
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /^Mark as paid$/ }))
    })

    await waitFor(() => {
      expect(store.actions).toHaveLength(1)
    })
    const action = store.actions[0]
    expect(action).toMatchObject({
      type: 'payment',
      payee: 'Landlord',
      amount: 15_000,
      status: 'repeated',
    })
    expect(action.templateId).toBe(store.templates[0].id)
    const account = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(account, store.actions, [])).toBe(85_000)
    expect(store.netWorth).toBe(85_000)

    // The month is paid, so the repeat is gone for it but recurs next month.
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).toBeNull()
    })
    act(() => {
      store.advanceMonth('2024-04')
    })
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Mark Paid Landlord as paid' }),
      ).toBeInTheDocument()
    })
  })

  it('offers one autocomplete suggestion per payee, in every payee form', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    seedAccounts(store)

    // Two payments naming the same payee with different case/padding: they
    // must collapse into a single suggestion, not two.
    recordPaymentInStore(store, {
      amount: '15000',
      payee: 'landlord ',
      date: '2024-03-05',
    })
    recordPaymentInStore(store, {
      amount: '2000',
      payee: 'Society association',
      date: '2024-03-06',
    })

    const suggestions = (datalistId: string) =>
      [...(document.getElementById(datalistId)?.children ?? [])].map(
        (o) => (o as HTMLOptionElement).value,
      )

    // Record form.
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /\+ Record Action/ }))
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Pay external payee/ }))
    })
    await waitFor(() => {
      expect(suggestions('cf-payee-suggestions')).toEqual([
        'landlord',
        'Society association',
      ])
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    })

    // Template form.
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Recurring template/ }))
    })
    act(() => {
      fireEvent.click(
        screen.getByRole('button', { name: /Pay external payee/ }),
      )
    })
    await waitFor(() => {
      expect(suggestions('tf-payee-suggestions')).toEqual([
        'landlord',
        'Society association',
      ])
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    })

    // Edit form.
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Edit Paid Society association' }),
      ).toBeInTheDocument()
    })
    act(() => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Edit Paid Society association' }),
      )
    })
    await waitFor(() => {
      expect(suggestions('ea-payee-suggestions')).toEqual([
        'landlord',
        'Society association',
      ])
    })
  })

  it('gates the Record button with a "Still needed" hint that clears when the form is valid', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    seedAccounts(store)

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /\+ Record Action/ }))
    })
    act(() => {
      fireEvent.click(
        screen.getByRole('button', { name: /Pay external payee/ }),
      )
    })

    const record = () => screen.getByRole('button', { name: /^Record$/ })
    expect(record()).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText('Amount must be a number.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Choose the account to pay from.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Enter the payee name.')).toBeInTheDocument()

    // Filling the missing fields removes exactly those reasons and enables
    // the button.
    act(() => {
      fireEvent.change(screen.getByLabelText(/Amount \*/), {
        target: { value: '15000' },
      })
      const from = screen.getByLabelText('Paid from') as HTMLSelectElement
      fireEvent.change(from, {
        target: {
          value:
            [...from.options].find((o) => o.textContent?.trim() === 'Bank Account 2')
              ?.value ?? '',
        },
      })
      fireEvent.change(screen.getByLabelText(/Payee \*/), {
        target: { value: 'Landlord' },
      })
    })

    expect(record()).not.toBeDisabled()
    expect(screen.queryByText('Still needed:')).toBeNull()
  })

  it('gates the edit modal Save button with the reason list and clears it on fix', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    seedAccounts(store)

    await recordPayment(store, { amount: '15000', payee: 'Landlord' })
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Edit Paid Landlord' }),
      ).toBeInTheDocument()
    })
    act(() => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Edit Paid Landlord' }),
      )
    })

    const save = () =>
      screen.getByRole('button', { name: /Save changes/ })
    expect(save()).not.toBeDisabled()

    // Clearing the payee gates Save and explains why.
    act(() => {
      fireEvent.change(screen.getByLabelText(/Payee \*/), {
        target: { value: '' },
      })
    })
    expect(save()).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(screen.getByText('Enter the payee name.')).toBeInTheDocument()

    act(() => {
      fireEvent.change(screen.getByLabelText(/Payee \*/), {
        target: { value: 'Landlord' },
      })
    })
    expect(save()).not.toBeDisabled()
    expect(screen.queryByText('Still needed:')).toBeNull()
  })
})