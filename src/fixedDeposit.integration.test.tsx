// Integration tests for fixed-deposit (emergency fund) flow: adding an FD
// account, creating an FD from Bank Account 2 (money moving bank → FD), and
// the recurring-template flow.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from './useStore'
import { accountBalance } from './storeLogic'
import { CashFlowPage } from './pages/CashFlowPage'
import { AccountsPage } from './pages/AccountsPage'
import type { StoreApi } from './useStore'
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

// Adds a bank account 2 and a fixed deposit, returning their ids.
const seedAccounts = (store: StoreApi) => {
  let bankId = ''
  let fdId = ''
  act(() => {
    bankId = store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 10_000,
    }).id
    fdId = store.addAccount({
      name: 'HDFC Fixed Deposit',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 0,
      accountType: 'fixed_deposit',
    }).id
  })
  return { bankId, fdId }
}

describe('fixed deposit store flow', () => {
  beforeEach(() => localStorage.clear())

  it('records an FD creation moving money from the bank into the FD', () => {
    const store = mount(() => null)
    const { bankId, fdId } = seedAccounts(store)
    const bank = () => store.accounts.find((a) => a.id === bankId)!
    const fd = () => store.accounts.find((a) => a.id === fdId)!

    act(() => {
      store.addAction({
        type: 'fixedDeposit',
        date: '2024-01-15',
        amount: 5000,
        currency: 'INR',
        accountIdFrom: bankId,
        accountIdTo: fdId,
        sourceLabel: '',
        notes: 'Emergency fund',
      })
    })

    expect(accountBalance(bank(), store.actions)).toBe(5000)
    expect(accountBalance(fd(), store.actions)).toBe(5000)
    // The move itself keeps net worth intact.
    expect(store.netWorth).toBe(10_000)
  })

  it('rejects an FD creation with a non-positive amount', () => {
    const store = mount(() => null)
    const { bankId, fdId } = seedAccounts(store)

    expect(() =>
      store.addAction({
        type: 'fixedDeposit',
        date: '2024-01-15',
        amount: 0,
        currency: 'INR',
        accountIdFrom: bankId,
        accountIdTo: fdId,
        sourceLabel: '',
        notes: '',
      }),
    ).toThrow(/greater than zero/)
  })

  it('rejects an FD creation that targets a bank account', () => {
    const store = mount(() => null)
    const { bankId } = seedAccounts(store)
    let bank2Id = ''
    act(() => {
      bank2Id = store.addAccount({
        name: 'Bank Account 1',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 0,
      }).id
    })

    expect(() =>
      store.addAction({
        type: 'fixedDeposit',
        date: '2024-01-15',
        amount: 1000,
        currency: 'INR',
        accountIdFrom: bankId,
        accountIdTo: bank2Id,
        sourceLabel: '',
        notes: '',
      }),
    ).toThrow(/fixed deposit account/)
  })

  it('persists fixed deposits and FD actions across reloads', () => {
    const store = mount((s) => <AccountsPage store={s} />, { router: true })
    const { bankId, fdId } = seedAccounts(store)
    act(() => {
      store.addAction({
        type: 'fixedDeposit',
        date: '2024-01-15',
        amount: 4000,
        currency: 'INR',
        accountIdFrom: bankId,
        accountIdTo: fdId,
        sourceLabel: '',
        notes: '',
      })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('fixed_deposit')
    expect(raw).toContain('fixedDeposit')

    const reloaded = mount((s) => <AccountsPage store={s} />, { router: true })
    expect(reloaded.accounts).toHaveLength(2)
    expect(
      reloaded.accounts.find((a) => a.accountType === 'fixed_deposit')?.name,
    ).toBe('HDFC Fixed Deposit')
  })
})

describe('fixed deposit UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('adds a fixed deposit from the AccountForm', async () => {
    const store = mount((s) => <AccountsPage store={s} />, { router: true })

    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'HDFC Fixed Deposit' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Fixed deposit' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))

    expect(store.accounts[0].accountType).toBe('fixed_deposit')
    await waitFor(() => {
      expect(screen.getByText('HDFC Fixed Deposit')).toBeInTheDocument()
      expect(screen.getByText(/Fixed deposit/)).toBeInTheDocument()
    })
  })

  it('records an FD creation from the CashFlowForm', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    const { bankId, fdId } = seedAccounts(store)

    fireEvent.click(screen.getByRole('button', { name: '+ Record Action' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Fixed deposit' }),
    )
    fireEvent.change(screen.getByLabelText('From (bank account)'), {
      target: { value: bankId },
    })
    fireEvent.change(screen.getByLabelText('Fixed deposit'), {
      target: { value: fdId },
    })
    fireEvent.change(screen.getByLabelText('Amount *'), {
      target: { value: '5000' },
    })
    // Preview shows the projected balances on both sides.
    expect(
      screen.getByText(/HDFC Fixed Deposit will become/),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Record' }))

    await waitFor(() => {
      const fd = store.actions.find((a) => a.type === 'fixedDeposit')
      expect(fd).toBeDefined()
      expect(fd!.amount).toBe(5000)
      expect(fd!.accountIdFrom).toBe(bankId)
      expect(fd!.accountIdTo).toBe(fdId)
    })
    expect(
      screen.getByText(/Fixed deposit – HDFC Fixed Deposit/),
    ).toBeInTheDocument()
  })

  it('marks a recurring fixed deposit as paid', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    const { bankId, fdId } = seedAccounts(store)

    act(() => {
      store.createTemplate({
        type: 'fixedDeposit',
        dayOfMonth: 3,
        amount: 2000,
        currency: 'INR',
        accountIdFrom: bankId,
        accountIdTo: fdId,
        sourceLabel: '',
        notes: 'Monthly FD',
      })
    })

    // The pending repeat appears.
    await waitFor(() => {
      expect(
        screen.getAllByText(/Fixed deposit – HDFC Fixed Deposit/).length,
      ).toBeGreaterThanOrEqual(1)
    })

    fireEvent.click(
      screen.getByRole('button', { name: /Mark Fixed deposit.* as paid/i }),
    )
    const input = screen.getByLabelText('Amount for this month')
    expect(input).toHaveValue(2000)
    fireEvent.click(screen.getByRole('button', { name: 'Mark as paid' }))

    await waitFor(() => {
      const fd = store.actions.find((a) => a.type === 'fixedDeposit')
      expect(fd).toBeDefined()
      expect(fd!.amount).toBe(2000)
      expect(fd!.status).toBe('repeated')
      expect(store.pendingRepeats).toHaveLength(0)
    })
    // Bank went down 2000, FD grew 2000: net worth unchanged.
    expect(store.netWorth).toBe(10_000)
  })
})