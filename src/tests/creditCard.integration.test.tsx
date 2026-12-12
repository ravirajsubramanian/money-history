// Integration tests for credit-card accounts: recording a bill (negative
// amount), paying it off with a transfer, and the recurring-template flow.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import  { useStore } from '../core/useStore'
import {
  accountBalance,
} from '../sections/accounts/logic'
import  { CashFlowPage } from '../sections/cash-flow/CashFlowPage'
import  { AccountsPage } from '../sections/accounts/AccountsPage'
import type { StoreApi } from '../core/useStore'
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

// Adds a bank account 2 and a credit card, returning their ids.
const seedAccounts = (store: StoreApi) => {
  let bankId = ''
  let cardId = ''
  act(() => {
    bankId = store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 10_000,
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

describe('credit card store flow', () => {
  beforeEach(() => localStorage.clear())

  it('records a bill as debt and pays it off with a transfer', () => {
    const store = mount(() => null)
    const { bankId, cardId } = seedAccounts(store)
    const card = () => store.accounts.find((a) => a.id === cardId)!
    const bank = () => store.accounts.find((a) => a.id === bankId)!

    // The bill arrives: negative amount on the card. Net worth drops by the
    // bill — the spend is real, it just lands as card debt for now.
    act(() => {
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
    expect(accountBalance(card(), store.actions, [])).toBe(-2500)
    expect(store.netWorth).toBe(10_000 - 2500)

    // Pay it off at once: transfer from Bank Account 2 into the card, which
    // clears the debt and moves the money out of the bank.
    act(() => {
      store.addAction({
        type: 'transfer',
        date: '2024-01-10',
        amount: 2500,
        currency: 'INR',
        accountIdFrom: bankId,
        accountIdTo: cardId,
        sourceLabel: '',
        notes: 'Bill payment',
      })
    })
    expect(accountBalance(card(), store.actions, [])).toBe(0)
    expect(accountBalance(bank(), store.actions, [])).toBe(10_000 - 2500)
    expect(store.netWorth).toBe(10_000 - 2500)

    // Removing the payoff leaves the outstanding bill again.
    act(() => {
      const payoff = store.actions.find((a) => a.type === 'transfer')!
      store.removeAction(payoff.id)
    })
    expect(accountBalance(card(), store.actions, [])).toBe(-2500)
    expect(store.netWorth).toBe(10_000 - 2500)
  })

  it('rejects a positive credit-bill amount', () => {
    const store = mount(() => null)
    const { cardId } = seedAccounts(store)

    expect(() =>
      store.addAction({
        type: 'creditBill',
        date: '2024-01-05',
        amount: 2500,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: cardId,
        sourceLabel: '',
        notes: '',
      }),
    ).toThrow(/negative amount/)
  })

  it('supports multiple credit cards independently', () => {
    const store = mount(() => null)
    const { cardId } = seedAccounts(store)
    let card2Id = ''
    act(() => {
      card2Id = store.addAccount({
        name: 'HSBC Card',
        bank: 'HSBC',
        currency: 'INR',
        openingBalance: 0,
        accountType: 'credit_card',
      }).id
    })

    act(() => {
      store.addAction({
        type: 'creditBill',
        date: '2024-01-05',
        amount: -2500,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: cardId,
        sourceLabel: '',
        notes: '',
      })
      store.addAction({
        type: 'creditBill',
        date: '2024-01-06',
        amount: -700,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: card2Id,
        sourceLabel: '',
        notes: '',
      })
    })
    // 10000 bank − 2500 − 700 debt.
    expect(store.netWorth).toBe(10_000 - 3200)
    expect(
      store.accounts.filter((a) => a.accountType === 'credit_card'),
    ).toHaveLength(2)
  })

  it('persists credit-card accounts and bills across reloads', () => {
    const store = mount((s) => <AccountsPage store={s} />, { router: true })
    const { cardId } = seedAccounts(store)
    act(() => {
      store.addAction({
        type: 'creditBill',
        date: '2024-01-05',
        amount: -900,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: cardId,
        sourceLabel: '',
        notes: '',
      })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('credit_card')
    expect(raw).toContain('-900')

    const reloaded = mount((s) => <AccountsPage store={s} />, { router: true })
    expect(reloaded.accounts).toHaveLength(2)
    expect(
      reloaded.accounts.find((a) => a.accountType === 'credit_card')?.name,
    ).toBe('Amazon Pay ICICI')
  })
})

describe('credit card UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('adds a credit card from the AccountForm', async () => {
    const store = mount((s) => <AccountsPage store={s} />, { router: true })

    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Amazon Pay ICICI' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Credit card' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))

    // The card is still a credit_card account — only its listing moved to
    // the Debts section (covered in debts.integration.test.tsx).
    expect(store.accounts[0].accountType).toBe('credit_card')
    await waitFor(() => {
      expect(
        screen.queryByText('Amazon Pay ICICI'),
      ).not.toBeInTheDocument()
    })
  })

  it('records a credit-card bill from the CashFlowForm', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    const { cardId } = seedAccounts(store)

    fireEvent.click(screen.getByRole('button', { name: '+ Record Action' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Credit card bill' }),
    )
    fireEvent.change(screen.getByLabelText('Credit card'), {
      target: { value: cardId },
    })
    fireEvent.change(screen.getByLabelText('Amount *'), {
      target: { value: '-2500' },
    })
    // Preview shows the projected card balance.
    expect(
      screen.getByText(/Amazon Pay ICICI will become .*2,500\.00/),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Record' }))

    await waitFor(() => {
      const bill = store.actions.find((a) => a.type === 'creditBill')
      expect(bill).toBeDefined()
      expect(bill!.amount).toBe(-2500)
      expect(bill!.accountIdTo).toBe(cardId)
    })
    // The action list shows the bill with its negative amount.
    expect(screen.getByText(/Card bill – Amazon Pay ICICI/)).toBeInTheDocument()
  })

  it('marks a recurring credit-card bill as paid', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    const { cardId } = seedAccounts(store)

    act(() => {
      store.createTemplate({
        type: 'creditBill',
        dayOfMonth: 5,
        amount: -1200,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: cardId,
        sourceLabel: '',
        notes: 'Monthly bill',
      })
    })

    // The pending repeat appears (alongside the template it came from).
    await waitFor(() => {
      expect(
        screen.getAllByText(/Card bill – Amazon Pay ICICI/).length,
      ).toBeGreaterThanOrEqual(1)
    })

    fireEvent.click(
      screen.getByRole('button', { name: /Mark Card bill.* as paid/i }),
    )
    // The adjust-amount input is pre-filled with the negative bill.
    const input = screen.getByLabelText('Amount for this month')
    expect(input).toHaveValue(-1200)
    fireEvent.click(screen.getByRole('button', { name: 'Mark as paid' }))

    await waitFor(() => {
      const bill = store.actions.find((a) => a.type === 'creditBill')
      expect(bill).toBeDefined()
      expect(bill!.amount).toBe(-1200)
      expect(bill!.status).toBe('repeated')
      expect(store.pendingRepeats).toHaveLength(0)
    })
  })
})
