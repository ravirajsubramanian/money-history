// Integration tests for the stocks & mutual-funds flow: creating a security
// holding, recording buys/redeems through the UI, broker accounts, and
// balance / net-worth effects.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import  { useStore } from '../../../core/useStore'
import {
  accountBalance,
} from '../../../sections/accounts/logic'
import  { InvestmentsPage } from '../../../sections/investments/InvestmentsPage'
import { EXTERNAL_TARGET } from '../../../sections/cash-flow/logic'
import type { StoreApi } from '../../../core/useStore'
import type { ReactNode } from 'react'

const mount = () => {
  let store!: StoreApi
  const inner = (
    <Provider
      onReady={(s) => { store = s }}
      Page={(s) => <InvestmentsPage store={s} />}
    />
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

const seedBank = (store: StoreApi) =>
  act(() => {
    store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 10_000,
    })
  })

const seedBroker = (store: StoreApi) =>
  act(() => {
    store.addAccount({
      name: 'Zerodha',
      bank: 'Zerodha',
      currency: 'INR',
      openingBalance: 0,
      accountType: 'broker',
    })
  })

describe('security store flow', () => {
  beforeEach(() => localStorage.clear())

  it('adds a stock holding with no transaction and records a buy', () => {
    const store = mount()
    seedBank(store)
    const bankId = store.accounts[0].id

    act(() => {
      store.addSecurity({ type: 'stock', name: 'Reliance', currency: 'INR' })
    })
    const invId = store.investments[0].id

    // A buy drawn from the bank account moves money out of it.
    act(() => {
      store.recordSecurityTransaction(invId, {
        date: '2024-03-01',
        kind: 'buy',
        units: 10,
        unitPrice: 2500,
        accountIdFrom: bankId,
        accountIdTo: '',
      })
    })
    expect(store.error).toBeNull()
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(
      10_000 - 25_000,
    )
    // Net worth is unchanged by the move itself.
    expect(store.netWorth).toBe(10_000)
  })

  it('records an existing holding with no money transaction', () => {
    const store = mount()
    seedBank(store)
    act(() => {
      store.addSecurity({
        type: 'mutual_fund',
        name: 'PPFAS Flexi Cap',
        currency: 'INR',
      })
    })
    const invId = store.investments[0].id
    act(() => {
      store.recordSecurityTransaction(invId, {
        date: '2022-01-10',
        kind: 'buy',
        units: 500,
        unitPrice: 48.2,
        accountIdFrom: null,
        accountIdTo: '',
      })
    })
    expect(store.error).toBeNull()
    // The bank account is untouched; the holding just adds value.
    expect(
      accountBalance(store.accounts[0], store.actions, store.investments),
    ).toBe(10_000)
    expect(store.netWorth).toBe(10_000 + 500 * 48.2)
  })

  it('tops up a broker account and buys stocks from it', () => {
    const store = mount()
    seedBank(store)
    seedBroker(store)
    const bankId = store.accounts[0].id
    const brokerId = store.accounts[1].id

    // Bank → broker transfer (regular transfer action).
    act(() => {
      store.addAction({
        type: 'transfer',
        date: '2024-03-01',
        amount: 50_000,
        currency: 'INR',
        accountIdFrom: bankId,
        accountIdTo: brokerId,
        sourceLabel: '',
        notes: 'Broker top-up',
      })
    })
    act(() => {
      store.addSecurity({ type: 'stock', name: 'TCS', currency: 'INR' })
    })
    const invId = store.investments[0].id
    act(() => {
      store.recordSecurityTransaction(invId, {
        date: '2024-03-05',
        kind: 'buy',
        units: 4,
        unitPrice: 3800,
        accountIdFrom: brokerId,
        accountIdTo: '',
      })
    })
    expect(store.error).toBeNull()
    const broker = store.accounts.find((a) => a.id === brokerId)!
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(
      accountBalance(broker, store.actions, store.investments),
    ).toBe(50_000 - 4 * 3800)
    expect(
      accountBalance(bank, store.actions, store.investments),
    ).toBe(10_000 - 50_000)
  })

  it('redeems units and gets the money into the bank account', () => {
    const store = mount()
    seedBank(store)
    const bankId = store.accounts[0].id
    act(() => {
      store.addSecurity({ type: 'mutual_fund', name: 'Nifty 50 Index', currency: 'INR' })
    })
    const invId = store.investments[0].id
    act(() => {
      store.recordSecurityTransaction(invId, {
        date: '2023-01-01',
        kind: 'buy',
        units: 100,
        unitPrice: 100,
        accountIdFrom: bankId,
        accountIdTo: '',
      })
      store.recordSecurityTransaction(invId, {
        date: '2024-04-01',
        kind: 'redeem',
        units: 40,
        unitPrice: 130,
        accountIdFrom: null,
        accountIdTo: bankId,
      })
    })
    expect(store.error).toBeNull()
    // -10000 +5200 from the fund.
    expect(
      accountBalance(store.accounts[0], store.actions, store.investments),
    ).toBe(10_000 - 10_000 + 5200)
  })

  it('rejects an over-redemption through the store', () => {
    const store = mount()
    seedBank(store)
    const bankId = store.accounts[0].id
    act(() => {
      store.addSecurity({ type: 'stock', name: 'INFY', currency: 'INR' })
    })
    const invId = store.investments[0].id
    act(() => {
      store.recordSecurityTransaction(invId, {
        date: '2024-01-01',
        kind: 'buy',
        units: 5,
        unitPrice: 1500,
        accountIdFrom: null,
        accountIdTo: '',
      })
    })
    // The store API reports validation failures via store.error.
    let result: unknown = 'unset'
    act(() => {
      result = store.recordSecurityTransaction(invId, {
        date: '2024-02-01',
        kind: 'redeem',
        units: 6,
        unitPrice: 1600,
        accountIdFrom: null,
        accountIdTo: bankId,
      })
    })
    expect(result).toBeNull()
    expect(store.error).toMatch(/more than the 5 units held/)
  })

  it('persists securities across reloads', () => {
    const store = mount()
    act(() => {
      store.addSecurity({ type: 'stock', name: 'Reliance', currency: 'INR' })
    })
    act(() => {
      store.recordSecurityTransaction(store.investments[0].id, {
        date: '2024-03-01',
        kind: 'buy',
        units: 10,
        unitPrice: 2500,
        accountIdFrom: null,
        accountIdTo: '',
      })
    })
    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('"type":"stock"')
    expect(raw).toContain('Reliance')

    const reloaded = mount()
    expect(reloaded.investments).toHaveLength(1)
    expect(reloaded.investments[0].type).toBe('stock')
  })
})

describe('securities UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('creates a mutual-fund holding and records a buy from the UI', async () => {
    const store = mount()
    seedBank(store)
    const bankId = store.accounts[0].id

    fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Equity' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mutual funds' }))
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'PPFAS Flexi Cap' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))
    expect(store.investments[0].type).toBe('mutual_fund')

    // Record a buy through the per-holding transaction form.
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Record transaction for PPFAS Flexi Cap',
      }),
    )
    fireEvent.change(screen.getByLabelText('NAV per unit *'), {
      target: { value: '52.5' },
    })
    fireEvent.change(screen.getByLabelText('Units *'), {
      target: { value: '100' },
    })
    fireEvent.change(screen.getByLabelText('Bought with (optional)'), {
      target: { value: bankId },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record buy' }))
    await waitFor(() =>
      expect(store.investments[0].type !== 'fixed_deposit' && (store.investments[0] as { transactions: unknown[] }).transactions).toHaveLength(1),
    )
    expect(
      accountBalance(
        store.accounts.find((a) => a.id === bankId)!,
        store.actions,
        store.investments,
      ),
    ).toBe(10_000 - 5250)

    // The holding shows up on the investments list.
    expect(screen.getByText('PPFAS Flexi Cap')).toBeInTheDocument()
  })

  it('deletes a transaction and undoes the deletion', async () => {
    const store = mount()
    act(() => {
      store.addSecurity({ type: 'stock', name: 'Reliance', currency: 'INR' })
    })
    act(() => {
      store.recordSecurityTransaction(store.investments[0].id, {
        date: '2024-03-01',
        kind: 'buy',
        units: 10,
        unitPrice: 2500,
        accountIdFrom: null,
        accountIdTo: '',
      })
    })

    fireEvent.click(
      screen.getByRole('button', {
        name: /Delete transaction of .* for Reliance/,
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete transaction' }))
    await waitFor(() => {
      const inv = store.investments[0]
      expect(
        (inv.type === 'stock' || inv.type === 'mutual_fund') ? inv.transactions : undefined,
      ).toHaveLength(0)
    })

    act(() => store.undoDelete())
    await waitFor(() => {
      const inv = store.investments[0]
      expect(
        (inv.type === 'stock' || inv.type === 'mutual_fund') ? inv.transactions : undefined,
      ).toHaveLength(1)
    })
  })
})
describe('security rename flow', () => {
  beforeEach(() => localStorage.clear())

  it('renames a stock holding from its card', async () => {
    const store = mount()
    seedBank(store)
    fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Equity' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stocks' }))
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Reliance' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))
    const invId = store.investments[0].id

    fireEvent.click(screen.getByRole('button', { name: 'Edit Reliance' }))
    expect(screen.getByLabelText('Name *')).toHaveValue('Reliance')
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Reliance Industries' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull(),
    )
    const inv = store.investments[0]
    expect(inv.id).toBe(invId)
    expect(inv.name).toBe('Reliance Industries')
    expect(screen.getByText('Reliance Industries')).toBeInTheDocument()
  })
})

describe('transaction and SIP NAV gates', () => {
  beforeEach(() => localStorage.clear())

  it('gates the transaction form and explains what is still needed', async () => {
    const store = mount()
    seedBank(store)
    act(() => {
      store.addSecurity({ type: 'stock', name: 'Reliance', currency: 'INR' })
    })

    fireEvent.click(
      screen.getByRole('button', { name: 'Record transaction for Reliance' }),
    )
    // A fresh buy form misses the units and the price; each reason is
    // named and the save stays gated.
    const recordBtn = screen.getByRole('button', { name: 'Record buy' })
    expect(recordBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText('Enter the units as a number.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Enter the Price per unit as a number.'),
    ).toBeInTheDocument()

    // The units are filled; only the price reason is left.
    fireEvent.change(screen.getByLabelText('Units *'), {
      target: { value: '10' },
    })
    expect(
      screen.queryByText('Enter the units as a number.'),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Enter the Price per unit as a number.'),
    ).toBeInTheDocument()

    // The price completes the form: the hint clears and the gate opens.
    fireEvent.change(screen.getByLabelText('Price per unit *'), {
      target: { value: '2500' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(recordBtn).toBeEnabled()

    // A redeem additionally needs the account the money lands in.
    fireEvent.click(screen.getByRole('button', { name: 'Redeem' }))
    expect(
      screen.getByText('Choose the account the money is redeemed into.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Record redeem' }),
    ).toBeDisabled()

    // Naming the account clears the hint again.
    fireEvent.change(screen.getByLabelText('Redeemed into *'), {
      target: { value: store.accounts[0].id },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Record redeem' }),
    ).toBeEnabled()
  })

  it('gates the SIP NAV modal and explains what is still needed', async () => {
    // Seed a bank and a fund with a SIP template due on the 1st — the
    // sweep on the next mount records the SIP, leaving the to-do open.
    const first = mount()
    seedBank(first)
    act(() => {
      first.addSecurity({
        type: 'mutual_fund',
        name: 'Nifty 50 Index Fund',
        currency: 'INR',
      })
    })
    const account = first.accounts.find((a) => a.accountType === 'savings')!
    const fund = first.investments.find(
      (i) => i.type === 'mutual_fund',
    )!
    act(() => {
      first.createTemplate({
        type: 'sip',
        dayOfMonth: 1,
        amount: 5000,
        currency: 'INR',
        accountIdFrom: account.id,
        accountIdTo: EXTERNAL_TARGET,
        sourceLabel: '',
        investmentId: fund.id,
        notes: '',
      })
    })

    mount()
    await waitFor(() =>
      expect(
        screen.getByText('SIPs awaiting purchase entry'),
      ).toBeInTheDocument(),
    )
    fireEvent.click(screen.getByRole('button', { name: /Enter NAV/ }))

    // A fresh modal misses the NAV entirely.
    const recordBtn = screen.getByRole('button', { name: 'Record purchase' })
    expect(recordBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText('Enter the NAV as a number.'),
    ).toBeInTheDocument()

    // A zero NAV is wrong rather than missing.
    fireEvent.change(screen.getByLabelText('NAV per unit *'), {
      target: { value: '0' },
    })
    expect(
      screen.queryByText('Enter the NAV as a number.'),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('The NAV must be greater than zero.'),
    ).toBeInTheDocument()

    // A pathological NAV overflows the derived units and stays gated.
    fireEvent.change(screen.getByLabelText('NAV per unit *'), {
      target: { value: '1e-320' },
    })
    expect(
      screen.getByText(
        'The NAV makes the derived units overflow — enter a larger NAV.',
      ),
    ).toBeInTheDocument()
    expect(recordBtn).toBeDisabled()

    // A valid NAV clears the hint and re-enables the save.
    fireEvent.change(screen.getByLabelText('NAV per unit *'), {
      target: { value: '50' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(recordBtn).toBeEnabled()
  })
})
