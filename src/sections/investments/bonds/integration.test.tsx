// Integration tests for the Bond flow: creating a bond (initial buy deducted
// from the funding bank account), recording a coupon and a redeem through the
// UI, deleting with undo, net worth on the dashboard, and load tolerance for
// saves that predate bonds.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import  { useStore } from '../../../core/useStore'
import {
  accountBalance,
} from '../../../sections/accounts/logic'
import {
  bondUnits,
} from '../../../sections/investments/bonds/logic'
import {
  investmentValue,
} from '../../../sections/investments/valuation'
import  { InvestmentsPage } from '../../../sections/investments/InvestmentsPage'
import  { HomePage } from '../../../sections/dashboard/HomePage'
import {
  STORAGE_KEY,
} from '../../../core/storage'
import type {
  BondInvestment,
} from '../../../sections/investments/bonds/types'
import type { StoreApi } from '../../../core/useStore'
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

const seedBank = (store: StoreApi) => {
  let bankId = ''
  act(() => {
    bankId = store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 30_000,
    }).id
  })
  return bankId
}

// Opens the Add Bond modal and fills in the required fields. 10 units at
// face value 1000 → 10,000 leaves the bank account.
const openAndFillBond = (
  store: StoreApi,
  {
    name = 'Govt Bond 2029',
    face = '1000',
    coupon = '7.5',
    maturity = '2029-01-15',
    units = '10',
    price = '1000',
  }: {
    name?: string
    face?: string
    coupon?: string
    maturity?: string
    units?: string
    price?: string
  } = {},
) => {
  const bankId = store.accounts.find((a) => a.accountType === 'savings')!.id
  fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
  fireEvent.click(screen.getByRole('button', { name: 'Fixed income' }))
  fireEvent.click(screen.getByRole('button', { name: 'Bond' }))
  fireEvent.change(screen.getByLabelText('Name *'), {
    target: { value: name },
  })
  fireEvent.change(screen.getByLabelText('Face value / unit *'), {
    target: { value: face },
  })
  fireEvent.change(screen.getByLabelText('Coupon rate % p.a. *'), {
    target: { value: coupon },
  })
  fireEvent.change(screen.getByLabelText('Maturity date *'), {
    target: { value: maturity },
  })
  fireEvent.change(screen.getByLabelText('Funded from (bank account) *'), {
    target: { value: bankId },
  })
  fireEvent.change(screen.getByLabelText('Initial units *'), {
    target: { value: units },
  })
  fireEvent.change(screen.getByLabelText('Buy price / unit *'), {
    target: { value: price },
  })
}

const bondOf = (store: StoreApi): BondInvestment => {
  const inv = store.investments[0]
  if (!inv || inv.type !== 'bond') throw new Error('expected a bond holding')
  return inv
}

describe('bond store flow', () => {
  beforeEach(() => localStorage.clear())

  it('buying a bond deducts from the bank and leaves net worth intact', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)

    act(() => {
      store.addBond({
        name: 'Govt Bond 2029',
        currency: 'INR',
        issuer: 'Govt of India',
        faceValuePerUnit: 1000,
        couponRatePct: 7.5,
        couponFrequency: 'yearly',
        issueDate: '2024-01-15',
        maturityDate: '2029-01-15',
        fundingAccountId: bankId,
        initialUnits: 10,
        initialUnitPrice: 1000,
      })
    })

    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(
      20_000,
    )
    // The move itself keeps net worth intact: bank −10,000, bond +10,000.
    expect(store.netWorth).toBe(30_000)
  })

  it('rejects a bond with a non-positive face value', () => {
    const store = mount(() => null)
    const bankId = seedBank(store)
    expect(() =>
      store.addBond({
        name: 'Bad Bond',
        currency: 'INR',
        issuer: '',
        faceValuePerUnit: 0,
        couponRatePct: 5,
        couponFrequency: 'yearly',
        issueDate: '2024-01-15',
        maturityDate: '2029-01-15',
        fundingAccountId: bankId,
        initialUnits: 1,
        initialUnitPrice: 1000,
      }),
    ).toThrow(/greater than zero/)
  })

  it('rejects a bond with no funding account', () => {
    const store = mount(() => null)
    expect(() =>
      store.addBond({
        name: 'Bad Bond',
        currency: 'INR',
        issuer: '',
        faceValuePerUnit: 1000,
        couponRatePct: 5,
        couponFrequency: 'yearly',
        issueDate: '2024-01-15',
        maturityDate: '2029-01-15',
        fundingAccountId: '',
        initialUnits: 1,
        initialUnitPrice: 1000,
      }),
    ).toThrow(/funded from/)
  })

  it('rejects funding a bond from a credit card', () => {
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
      store.addBond({
        name: 'Bad Bond',
        currency: 'INR',
        issuer: '',
        faceValuePerUnit: 1000,
        couponRatePct: 5,
        couponFrequency: 'yearly',
        issueDate: '2024-01-15',
        maturityDate: '2029-01-15',
        fundingAccountId: cardId,
        initialUnits: 1,
        initialUnitPrice: 1000,
      }),
    ).toThrow(/bank account/)
  })

  it('persists bonds across reloads', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    act(() => {
      store.addBond({
        name: 'Govt Bond 2029',
        currency: 'INR',
        issuer: 'Govt of India',
        faceValuePerUnit: 1000,
        couponRatePct: 7.5,
        couponFrequency: 'yearly',
        issueDate: '2024-01-15',
        maturityDate: '2029-01-15',
        fundingAccountId: store.accounts[0].id,
        initialUnits: 10,
        initialUnitPrice: 1000,
      })
    })

    const raw = localStorage.getItem(STORAGE_KEY)
    expect(raw).toContain('"bond"')
    expect(raw).toContain('Govt Bond 2029')

    const reloaded = mount(
      (s) => <InvestmentsPage store={s} />,
      { router: true },
    )
    expect(reloaded.investments).toHaveLength(1)
    expect(bondOf(reloaded).transactions).toHaveLength(1)
  })

  it('loads a save from before bonds existed', () => {
    // An older save has only FDs in the investments array; it must load
    // without a version bump and keep working.
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        accounts: [],
        actions: [],
        templates: [],
        debts: [],
        tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] },
        investments: [
          {
            id: 'fd-1',
            type: 'fixed_deposit',
            name: 'Old FD',
            currency: 'INR',
            principal: 5000,
            fundingAccountId: 'bank-1',
            brokerAccountId: null,
            startDate: '2020-01-01',
            maturityDate: '2025-01-01',
            interestRatePct: 7,
            interestPayout: 'on_maturity',
            maturityHandling: 'reinvest_all',
          },
        ],
      }),
    )
    const store = mount(() => null)
    expect(store.investments).toHaveLength(1)
    expect(store.investments[0].type).toBe('fixed_deposit')
    // A bond can still be added on top of the legacy save.
    let bankId = ''
    act(() => {
      bankId = store.addAccount({
        name: 'Bank',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance: 1000,
      }).id
    })
    act(() => {
      store.addBond({
        name: 'New Bond',
        currency: 'INR',
        issuer: '',
        faceValuePerUnit: 1000,
        couponRatePct: 5,
        couponFrequency: 'quarterly',
        issueDate: '2024-01-15',
        maturityDate: '2029-01-15',
        fundingAccountId: bankId,
        initialUnits: 1,
        initialUnitPrice: 1000,
      })
    })
    expect(store.investments).toHaveLength(2)
  })
})

describe('bonds UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('gates the add form with a Still needed hint that clears when filled', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)

    fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fixed income' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bond' }))
    const addBtn = screen.getByRole('button', { name: 'Add bond' })
    expect(addBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(screen.getByText('The bond name is required.')).toBeInTheDocument()
    expect(
      screen.getByText('The maturity date is required.'),
    ).toBeInTheDocument()

    const bankId = store.accounts.find((a) => a.accountType === 'savings')!.id
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Govt Bond 2029' },
    })
    fireEvent.change(screen.getByLabelText('Face value / unit *'), {
      target: { value: '1000' },
    })
    fireEvent.change(screen.getByLabelText('Coupon rate % p.a. *'), {
      target: { value: '7.5' },
    })
    fireEvent.change(screen.getByLabelText('Maturity date *'), {
      target: { value: '2029-01-15' },
    })
    fireEvent.change(screen.getByLabelText('Funded from (bank account) *'), {
      target: { value: bankId },
    })
    fireEvent.change(screen.getByLabelText('Initial units *'), {
      target: { value: '10' },
    })
    fireEvent.change(screen.getByLabelText('Buy price / unit *'), {
      target: { value: '1000' },
    })

    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(addBtn).toBeEnabled()
  })

  it('adds a bond from the add-investment flow', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)

    openAndFillBond(store)
    fireEvent.change(screen.getByLabelText('Coupon frequency'), {
      target: { value: 'quarterly' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add bond' }))

    await waitFor(() => {
      expect(store.investments).toHaveLength(1)
    })
    const bond = bondOf(store)
    expect(bond.name).toBe('Govt Bond 2029')
    expect(bond.faceValuePerUnit).toBe(1000)
    expect(bond.couponFrequency).toBe('quarterly')
    expect(bondUnits(bond)).toBe(10)
    expect(investmentValue(bond)).toBe(10_000)

    // The list shows the holding and the bank balance reflects the buy.
    expect(screen.getByText('Govt Bond 2029')).toBeInTheDocument()
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(
      20_000,
    )
  })

  it('records a coupon, then a redeem, through the UI', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillBond(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add bond' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    const bankId = store.accounts[0].id
    const bank = () =>
      accountBalance(
        store.accounts.find((a) => a.id === bankId)!,
        store.actions,
        store.investments,
      )

    // Record a coupon paid into the bank account.
    fireEvent.click(
      screen.getByRole('button', { name: 'Record transaction for Govt Bond 2029' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Coupon' }))
    fireEvent.change(screen.getByLabelText('Coupon amount *'), {
      target: { value: '750' },
    })
    fireEvent.change(screen.getByLabelText('Paid to (bank account) *'), {
      target: { value: bankId },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record transaction' }))

    await waitFor(() => {
      expect(bondOf(store).transactions).toHaveLength(2)
    })
    expect(bondUnits(bondOf(store))).toBe(10) // coupons don't change units
    expect(investmentValue(bondOf(store))).toBe(10_000) // nor value
    expect(bank()).toBe(20_750) // coupon is pure income
    expect(store.netWorth).toBe(30_750)

    // Redeem at maturity.
    fireEvent.click(
      screen.getByRole('button', { name: 'Record transaction for Govt Bond 2029' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Redeem' }))
    fireEvent.change(screen.getByLabelText(/^Units/), {
      target: { value: '10' },
    })
    fireEvent.change(screen.getByLabelText('Paid to (bank account) *'), {
      target: { value: bankId },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record transaction' }))

    await waitFor(() => {
      expect(bondOf(store).transactions).toHaveLength(3)
    })
    expect(bondUnits(bondOf(store))).toBe(0)
    expect(investmentValue(bondOf(store))).toBe(0)
    expect(bank()).toBe(30_750) // redeem pays face value back
  })

  it('suggests a coupon amount from the coupon terms', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillBond(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add bond' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(
      screen.getByRole('button', { name: 'Record transaction for Govt Bond 2029' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Coupon' }))
    // 10 units × ₹1,000 × 7.5% yearly = ₹750 suggested.
    const suggested = screen.getByRole('button', { name: /₹750/ })
    fireEvent.click(suggested)
    expect(screen.getByLabelText('Coupon amount *')).toHaveValue(750)
  })

  it('gates the transaction modal and explains what is still needed', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillBond(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add bond' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(
      screen.getByRole('button', { name: 'Record transaction for Govt Bond 2029' }),
    )
    // Opened on the Coupon kind: the amount and the bank account are
    // missing, and each shows as its own reason.
    const recordBtn = screen.getByRole('button', {
      name: 'Record transaction',
    })
    expect(recordBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText('Enter the coupon amount as a number.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Choose the bank account the payment lands in.',
      ),
    ).toBeInTheDocument()

    // Naming the account leaves only the amount reason.
    fireEvent.change(screen.getByLabelText('Paid to (bank account) *'), {
      target: { value: store.accounts[0].id },
    })
    expect(
      screen.queryByText(
        'Choose the bank account the payment lands in.',
      ),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Enter the coupon amount as a number.'),
    ).toBeInTheDocument()

    // The amount completes the form: the hint clears and the gate opens.
    fireEvent.change(screen.getByLabelText('Coupon amount *'), {
      target: { value: '750' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(recordBtn).toBeEnabled()
  })

  it('deletes a bond transaction with undo', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillBond(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add bond' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    // The history row shows the initial buy; deleting it is undoable.
    fireEvent.click(
      screen.getByRole('button', {
        name: /Delete Buy .* on Govt Bond 2029/,
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete transaction' }))
    await waitFor(() => {
      expect(bondOf(store).transactions).toHaveLength(0)
    })

    act(() => store.undoDelete())
    await waitFor(() => {
      expect(bondOf(store).transactions).toHaveLength(1)
    })
    expect(bondUnits(bondOf(store))).toBe(10)
  })

  it('rejects an over-redemption through the UI', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillBond(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add bond' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(
      screen.getByRole('button', { name: 'Record transaction for Govt Bond 2029' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Redeem' }))
    fireEvent.change(screen.getByLabelText(/^Units/), {
      target: { value: '11' },
    })
    fireEvent.change(screen.getByLabelText('Paid to (bank account) *'), {
      target: { value: store.accounts[0].id },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record transaction' }))

    await waitFor(() => {
      expect(screen.getByText(/more units than are held/)).toBeInTheDocument()
    })
    expect(bondOf(store).transactions).toHaveLength(1)
  })

  it('deletes a bond and undoes the deletion', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    openAndFillBond(store)
    fireEvent.click(screen.getByRole('button', { name: 'Add bond' }))
    await waitFor(() => expect(store.investments).toHaveLength(1))

    fireEvent.click(
      screen.getByRole('button', { name: 'Delete Govt Bond 2029' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(0))

    act(() => store.undoDelete())
    await waitFor(() => expect(store.investments).toHaveLength(1))
    expect(bondUnits(bondOf(store))).toBe(10)
  })

  it('shows the bond on the dashboard net worth', async () => {
    const store = mount((s) => <HomePage store={s} />, { router: true })
    seedBank(store)
    act(() => {
      store.addBond({
        name: 'Govt Bond 2029',
        currency: 'INR',
        issuer: 'Govt of India',
        faceValuePerUnit: 1000,
        couponRatePct: 7.5,
        couponFrequency: 'yearly',
        issueDate: '2024-01-15',
        maturityDate: '2029-01-15',
        fundingAccountId: store.accounts[0].id,
        initialUnits: 10,
        initialUnitPrice: 1000,
      })
    })

    // Funding the bond left the total at the opening balance; the bond flows
    // into net worth through investmentValue with no Home changes.
    expect(store.netWorth).toBe(30_000)
    expect(screen.getByText(/1 investment/)).toBeInTheDocument()
  })
})