// Issues #22 + #3, end to end: the automatic sweep records a due SIP /
// donation template when the store mounts, and the SIP NAV to-do on the
// Dashboard and Investments pages completes the purchase.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../core/useStore'
import { HomePage } from '../sections/dashboard/HomePage'
import { InvestmentsPage } from '../sections/investments/InvestmentsPage'
import { EXTERNAL_TARGET } from '../sections/cash-flow/logic'
import type { SecurityInvestment } from '../sections/investments/securities/types'
import type { StoreApi } from '../core/useStore'
import type { ReactNode } from 'react'

const mount = (Page: (s: StoreApi) => ReactNode) => {
  let store!: StoreApi
  const inner = <Provider onReady={(s) => { store = s }} Page={Page} />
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

// Seed a store with a bank account and a mutual-fund holding.
const seed = (store: StoreApi) => {
  act(() => {
    store.addAccount({
      name: 'HDFC Savings',
      bank: 'HDFC',
      currency: 'INR',
      openingBalance: 20000,
    })
    store.addSecurity({ type: 'mutual_fund', name: 'Nifty 50 Index Fund', currency: 'INR' })
  })
}

// Create a SIP template due on the 1st — always due, whatever today is.
const createSipTemplate = (store: StoreApi) => {
  const account = store.accounts.find((a) => a.accountType === 'savings')!
  const fund = store.investments.find((i) => i.type === 'mutual_fund')!
  act(() => {
    store.createTemplate({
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
}

describe('automatic sweep on store mount', () => {
  beforeEach(() => localStorage.clear())

  it('records a due SIP template when the store is (re)loaded', () => {
    const first = mount(() => null)
    seed(first)
    createSipTemplate(first)
    const netWorthBefore = first.netWorth

    // A fresh hook call loads the persisted template and sweeps: the SIP is
    // due on the 1st, so it records itself.
    const reloaded = mount(() => null)
    expect(reloaded.actions).toHaveLength(1)
    expect(reloaded.actions[0].type).toBe('sip')
    expect(reloaded.actions[0].amount).toBe(5000)
    expect(reloaded.actions[0].status).toBe('auto')
    expect(reloaded.actions[0].templateId).toBe(first.templates[0].id)
    // The money left the bank and the units are not recorded yet.
    expect(reloaded.netWorth).toBe(netWorthBefore - 5000)
  })

  it('the sweep is idempotent across reloads', () => {
    const first = mount(() => null)
    seed(first)
    createSipTemplate(first)

    mount(() => null)
    const second = mount(() => null)
    // Still exactly one deduction for this month.
    expect(second.actions.filter((a) => a.type === 'sip')).toHaveLength(1)
  })

  it('records a due donation template too', () => {
    const first = mount(() => null)
    seed(first)
    act(() => {
      const account = first.accounts.find((a) => a.accountType === 'savings')!
      first.createTemplate({
        type: 'donation',
        dayOfMonth: 1,
        amount: 250,
        currency: 'INR',
        accountIdFrom: account.id,
        accountIdTo: EXTERNAL_TARGET,
        sourceLabel: '',
        payee: 'Robin Hood Army',
        notes: '',
      })
    })

    const reloaded = mount(() => null)
    expect(reloaded.actions).toHaveLength(1)
    expect(reloaded.actions[0].type).toBe('donation')
    expect(reloaded.actions[0].payee).toBe('Robin Hood Army')
  })

  it('an automatic template never shows up as a pending repeat', () => {
    const first = mount(() => null)
    seed(first)
    createSipTemplate(first)
    const reloaded = mount(() => null)
    expect(reloaded.pendingRepeats).toHaveLength(0)
  })
})

describe('SIP NAV to-do (issue #3)', () => {
  beforeEach(() => localStorage.clear())

  // Seed a store, let the sweep record the due SIP, record its NAV purchase
  // and return the reloaded store plus the SIP action.
  const seededWithPurchase = () => {
    const first = mount(() => null)
    seed(first)
    createSipTemplate(first)
    const reloaded = mount(() => null)
    const sip = reloaded.actions.find((a) => a.type === 'sip')!
    const tx = reloaded.recordSipPurchase(sip.id, 50)
    expect(tx).not.toBeNull()
    return { reloaded, sip }
  }

  it('HomePage shows the to-do, and entering the NAV completes it', async () => {
    const first = mount(() => null)
    seed(first)
    createSipTemplate(first)

    const home = mount((s) => <HomePage store={s} />)
    await waitFor(() => {
      expect(screen.getByText('SIPs awaiting purchase entry')).toBeInTheDocument()
    })
    expect(screen.getByText('SIP – Nifty 50 Index Fund')).toBeInTheDocument()

    const netWorthBeforeNav = home.netWorth

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Enter NAV/ }))
    })
    fireEvent.change(screen.getByLabelText('NAV per unit *'), {
      target: { value: '50' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Record purchase' }))
    })

    await waitFor(() => {
      expect(
        screen.queryByText('SIPs awaiting purchase entry'),
      ).not.toBeInTheDocument()
    })
    // units = 5000 / 50 = 100 at NAV 50 → the fund is worth the SIP amount.
    expect(home.netWorth).toBe(netWorthBeforeNav + 5000)
  })

  it('InvestmentsPage shows the same to-do', async () => {
    const first = mount(() => null)
    seed(first)
    createSipTemplate(first)

    mount((s) => <InvestmentsPage store={s} />)
    await waitFor(() => {
      expect(screen.getByText('SIPs awaiting purchase entry')).toBeInTheDocument()
    })
    expect(screen.getByText('SIP – Nifty 50 Index Fund')).toBeInTheDocument()
  })

  it('blocks editing the amount or fund of a SIP whose purchase is recorded', () => {
    const { reloaded, sip } = seededWithPurchase()
    // A second mutual fund, so switching to it is a valid payload that only
    // the recorded-purchase guard can reject.
    act(() => {
      reloaded.addSecurity({
        type: 'mutual_fund',
        name: 'Other Fund',
        currency: 'INR',
      })
    })
    const otherFundId = reloaded.investments[1].id
    const txs = (): SecurityInvestment['transactions'] =>
      (reloaded.investments[0] as SecurityInvestment).transactions
    const base = {
      type: 'sip' as const,
      date: sip.date,
      currency: 'INR',
      accountIdFrom: sip.accountIdFrom,
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      investmentId: sip.investmentId ?? null,
      notes: '',
    }
    // Amount change: rejected.
    expect(() =>
      act(() => {
        reloaded.updateAction(sip.id, { ...base, amount: 6000 })
      }),
    ).toThrow('This SIP purchase is already recorded')
    // Fund change: rejected.
    expect(() =>
      act(() => {
        reloaded.updateAction(sip.id, {
          ...base,
          amount: 5000,
          investmentId: otherFundId,
        })
      }),
    ).toThrow('This SIP purchase is already recorded')
    // Date change: also rejected — the linked buy is dated by the deduction,
    // so moving the action alone would desynchronise the two.
    expect(() =>
      act(() => {
        reloaded.updateAction(sip.id, { ...base, amount: 5000, date: '2025-01-02' })
      }),
    ).toThrow('This SIP purchase is already recorded')
    // A notes-only edit stays allowed.
    act(() => {
      reloaded.updateAction(sip.id, { ...base, amount: 5000, notes: 'fixed' })
    })
    expect(reloaded.actions[0].notes).toBe('fixed')
    expect(reloaded.actions[0].date).toBe(sip.date)
    expect(txs()).toHaveLength(1)
  })

  it('deleting a recorded SIP removes its purchase too, and undo restores both', () => {
    const { reloaded, sip } = seededWithPurchase()
    const fundId = reloaded.investments[0].id

    act(() => {
      reloaded.removeAction(sip.id)
    })
    expect(reloaded.actions).toHaveLength(0)
    // The purchase went with it — the units must not keep counting.
    expect(
      (reloaded.investments[0] as SecurityInvestment).transactions,
    ).toHaveLength(0)
    expect(reloaded.lastDeleted?.kind).toBe('action')
    expect(reloaded.lastDeleted && 'sipPurchase' in reloaded.lastDeleted
      ? reloaded.lastDeleted.sipPurchase
      : undefined).toBeDefined()

    act(() => {
      reloaded.undoDelete()
    })
    expect(reloaded.actions).toHaveLength(1)
    expect(reloaded.actions[0].id).toBe(sip.id)
    expect(
      (reloaded.investments[0] as SecurityInvestment).transactions,
    ).toHaveLength(1)
    expect(
      (reloaded.investments[0] as SecurityInvestment).transactions[0].sipId,
    ).toBe(sip.id)
    void fundId
  })

  it('blocks deleting a mutual fund a SIP still invests in', () => {
    const first = mount(() => null)
    seed(first)
    createSipTemplate(first)
    const reloaded = mount(() => null)
    const fundId = reloaded.investments[0].id

    act(() => {
      reloaded.removeInvestment(fundId)
    })
    expect(reloaded.investments).toHaveLength(1)
    expect(reloaded.error).toMatch(/A SIP still invests in this holding/)
  })

  it('undo restores the purchase at its original same-day position', () => {
    const { reloaded, sip } = seededWithPurchase()
    // A second, later-recorded buy on the same date lands after the SIP buy.
    act(() => {
      reloaded.recordSecurityTransaction(sip.investmentId!, {
        date: sip.date,
        kind: 'buy',
        units: 1,
        unitPrice: 50,
        accountIdFrom: null,
        accountIdTo: '',
      })
    })
    const txs = (): SecurityInvestment['transactions'] =>
      (reloaded.investments[0] as SecurityInvestment).transactions
    expect(txs()).toHaveLength(2)
    expect(txs()[0].sipId).toBe(sip.id)

    act(() => {
      reloaded.removeAction(sip.id)
    })
    expect(txs()).toHaveLength(1)
    expect(txs()[0].sipId).toBeUndefined()

    act(() => {
      reloaded.undoDelete()
    })
    // The SIP buy comes back at index 0 — the prior order, not appended.
    expect(txs()).toHaveLength(2)
    expect(txs()[0].sipId).toBe(sip.id)
    expect(txs()[1].sipId).toBeUndefined()
  })

  it('blocks deleting a recorded SIP whose purchase a redeem depends on', () => {
    const { reloaded, sip } = seededWithPurchase()
    const bank = reloaded.accounts.find((a) => a.accountType === 'savings')!
    // Redeem the units the SIP bought (dated on the deduction itself, so
    // the redeem draws on the SIP buy rather than preceding it).
    act(() => {
      reloaded.recordSecurityTransaction(sip.investmentId!, {
        date: sip.date,
        kind: 'redeem',
        units: 100,
        unitPrice: 50,
        accountIdFrom: null,
        accountIdTo: bank.id,
      })
    })

    act(() => {
      reloaded.removeAction(sip.id)
    })
    // The deletion is rejected: the remaining history would be invalid.
    expect(reloaded.actions).toHaveLength(1)
    expect(reloaded.error).toMatch(/cannot be deleted/)
    expect(
      (reloaded.investments[0] as SecurityInvestment).transactions,
    ).toHaveLength(2)
  })
})