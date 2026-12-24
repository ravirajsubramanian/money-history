// Integration tests for the physical-gold flow: creating a holding, adding
// and editing items, selling an item (proceeds into a bank account),
// deleting an item with undo, net worth on the dashboard, and load tolerance
// for saves that predate gold.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import  { useStore } from '../../../core/useStore'
import {
  accountBalance,
} from '../../../sections/accounts/logic'
import {
  investmentValue,
} from '../../../sections/investments/valuation'
import  { GOLD_RATES_PER_GRAM } from '../../../config'
import  { InvestmentsPage } from '../../../sections/investments/InvestmentsPage'
import  { HomePage } from '../../../sections/dashboard/HomePage'
import {
  STORAGE_KEY,
} from '../../../core/storage'
import type {
  GoldInvestment,
} from '../../../sections/investments/gold/types'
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

const goldOf = (store: StoreApi): GoldInvestment => {
  const inv = store.investments[0]
  if (!inv || inv.type !== 'gold') throw new Error('expected a gold holding')
  return inv
}

// Creates the holding and one 22K, 20 g item through the store API. Returns
// the holding as freshly constructed (identity fields only — read current
// state from store.investments, which useStore replaces on every mutation).
const seedGold = (store: StoreApi) => {
  let gold!: GoldInvestment
  act(() => {
    gold = store.addGold({ name: 'Family Gold', currency: 'INR' })
    store.addGoldItem(gold.id, {
      name: 'Bridal necklace',
      form: 'jewellery',
      karat: 22,
      weightGrams: 20,
      color: 'yellow',
      broker: 'SVR Jewellers',
      storage: 'bank locker',
      photos: '',
      purchaseDate: '2023-05-01',
      purchasePrice: 120_000,
      notes: 'SVR Jewellers',
    })
  })
  return gold
}

describe('gold store flow', () => {
  beforeEach(() => localStorage.clear())

  it('gold counts towards net worth without moving cash', () => {
    const store = mount(() => null)
    seedBank(store)
    seedGold(store)

    const bank = store.accounts[0]
    expect(accountBalance(bank, store.actions, store.investments)).toBe(30_000)
    expect(investmentValue(goldOf(store))).toBe(20 * GOLD_RATES_PER_GRAM[22])
    expect(store.netWorth).toBe(30_000 + 20 * GOLD_RATES_PER_GRAM[22])
  })

  it('rejects an item with a non-positive weight', () => {
    const store = mount(() => null)
    let gold!: GoldInvestment
    act(() => {
      gold = store.addGold({ name: 'Family Gold', currency: 'INR' })
    })
    expect(() =>
      store.addGoldItem(gold.id, {
        name: 'Bad item',
        form: 'coin',
        karat: 24,
        weightGrams: 0,
        purchaseDate: '',
        purchasePrice: null,
        notes: '',
      }),
    ).toThrow(/greater than zero/)
  })

  it('persists gold across reloads', () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    seedGold(store)

    const raw = localStorage.getItem(STORAGE_KEY)
    expect(raw).toContain('"gold"')
    expect(raw).toContain('Bridal necklace')

    const reloaded = mount(
      (s) => <InvestmentsPage store={s} />,
      { router: true },
    )
    expect(reloaded.investments).toHaveLength(1)
    expect(goldOf(reloaded).items).toHaveLength(1)
    expect(goldOf(reloaded).items[0].weightGrams).toBe(20)
  })

  it('loads a save from before gold existed', () => {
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
    act(() => {
      store.addGold({ name: 'Family Gold', currency: 'INR' })
    })
    expect(store.investments).toHaveLength(2)
    expect(store.investments[1].type).toBe('gold')
  })
})

describe('gold UI flow', () => {
  beforeEach(() => localStorage.clear())

  it('adds a holding from the add-investment flow, then an item from the item form', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)

    fireEvent.click(screen.getByRole('button', { name: '+ Add Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Gold' }))
    fireEvent.change(screen.getByLabelText('Name *'), {
      target: { value: 'Family Gold' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add gold' }))

    await waitFor(() => expect(store.investments).toHaveLength(1))
    expect(goldOf(store).name).toBe('Family Gold')

    fireEvent.click(
      screen.getByRole('button', { name: 'Add gold item to Family Gold' }),
    )
    fireEvent.change(screen.getByLabelText('Item identity'), {
      target: { value: 'Bridal necklace' },
    })
    fireEvent.change(screen.getByLabelText('Karat *'), {
      target: { value: '22' },
    })
    fireEvent.change(screen.getByLabelText('Gold colour *'), {
      target: { value: 'yellow' },
    })
    fireEvent.change(screen.getByLabelText('Weight (grams) *'), {
      target: { value: '20' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))

    await waitFor(() => {
      expect(goldOf(store).items).toHaveLength(1)
    })
    const item = goldOf(store).items[0]
    expect(item.name).toBe('Bridal necklace')
    expect(item.karat).toBe(22)
    expect(item.weightGrams).toBe(20)
    expect(investmentValue(goldOf(store))).toBe(20 * GOLD_RATES_PER_GRAM[22])
    // The card shows the item line and the holding total.
    expect(
      screen.getByRole('button', { name: 'Edit Bridal necklace' }),
    ).toBeInTheDocument()
    expect(store.netWorth).toBe(30_000 + 20 * GOLD_RATES_PER_GRAM[22])
  })

  it('edits an item through the UI', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    seedGold(store)
    const itemId = goldOf(store).items[0].id

    fireEvent.click(screen.getByRole('button', { name: 'Edit Bridal necklace' }))
    fireEvent.change(screen.getByLabelText('Item identity'), {
      target: { value: 'Bridal set' },
    })
    fireEvent.change(screen.getByLabelText('Weight (grams) *'), {
      target: { value: '25' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => {
      expect(goldOf(store).items).toHaveLength(1)
    })
    const item = goldOf(store).items[0]
    expect(item.id).toBe(itemId) // identity preserved
    expect(item.name).toBe('Bridal set')
    expect(item.weightGrams).toBe(25)
    expect(investmentValue(goldOf(store))).toBe(25 * GOLD_RATES_PER_GRAM[22])
  })

  it('sells an item and pays the proceeds into the bank account', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    const bankId = seedBank(store)
    seedGold(store)

    fireEvent.click(screen.getByRole('button', { name: 'Sell Bridal necklace' }))
    fireEvent.change(screen.getByLabelText('Proceeds paid to (bank account) *'), {
      target: { value: bankId },
    })
    fireEvent.change(screen.getByLabelText('Amount received *'), {
      target: { value: '150000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record sale' }))

    await waitFor(() => {
      expect(goldOf(store).items[0].sold).not.toBeNull()
    })
    const item = goldOf(store).items[0]
    expect(item.sold).toEqual({
      date: expect.any(String),
      accountId: bankId,
      amount: 150_000,
    })
    expect(investmentValue(goldOf(store))).toBe(0)
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(
      30_000 + 150_000,
    )
    expect(store.netWorth).toBe(30_000 + 150_000)
    // A sold item offers no Sell button any more.
    expect(
      screen.queryByRole('button', { name: 'Sell Bridal necklace' }),
    ).not.toBeInTheDocument()
  })

  it('gates the item form and explains what is still needed', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    seedGold(store)

    fireEvent.click(
      screen.getByRole('button', { name: 'Add gold item to Family Gold' }),
    )
    // A fresh add-form misses the weight and the colour; each reason is
    // named and the save stays gated.
    const addBtn = screen.getByRole('button', { name: 'Add item' })
    expect(addBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText('Enter the weight as a number.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Choose the gold colour.')).toBeInTheDocument()

    // The weight is filled; only the colour reason is left.
    fireEvent.change(screen.getByLabelText('Weight (grams) *'), {
      target: { value: '10' },
    })
    expect(
      screen.queryByText('Enter the weight as a number.'),
    ).not.toBeInTheDocument()
    expect(screen.getByText('Choose the gold colour.')).toBeInTheDocument()

    // The colour completes the form: the hint clears and the gate opens.
    fireEvent.change(screen.getByLabelText('Gold colour *'), {
      target: { value: 'yellow' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(addBtn).toBeEnabled()
  })

  it('gates the sale modal and explains what is still needed', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    seedGold(store)

    fireEvent.click(screen.getByRole('button', { name: 'Sell Bridal necklace' }))
    // The date defaults to today; the account and the amount are missing.
    const saleBtn = screen.getByRole('button', { name: 'Record sale' })
    expect(saleBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Choose the bank account the proceeds are paid to.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Enter the amount received as a number.'),
    ).toBeInTheDocument()

    // Naming the account leaves only the amount reason.
    fireEvent.change(
      screen.getByLabelText('Proceeds paid to (bank account) *'),
      { target: { value: store.accounts[0].id } },
    )
    expect(
      screen.queryByText(
        'Choose the bank account the proceeds are paid to.',
      ),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Enter the amount received as a number.'),
    ).toBeInTheDocument()

    // The amount completes the form: the hint clears and the gate opens.
    fireEvent.change(screen.getByLabelText('Amount received *'), {
      target: { value: '150000' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(saleBtn).toBeEnabled()
  })

  it('deletes an item with undo', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    seedGold(store)

    fireEvent.click(screen.getByRole('button', { name: 'Delete Bridal necklace' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete item' }))
    await waitFor(() => {
      expect(goldOf(store).items).toHaveLength(0)
    })

    act(() => store.undoDelete())
    await waitFor(() => {
      expect(goldOf(store).items).toHaveLength(1)
    })
    expect(goldOf(store).items[0].name).toBe('Bridal necklace')
  })

  it('deletes the holding and undoes the deletion', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    seedGold(store)

    fireEvent.click(screen.getByRole('button', { name: 'Delete Family Gold' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    await waitFor(() => expect(store.investments).toHaveLength(0))

    act(() => store.undoDelete())
    await waitFor(() => expect(store.investments).toHaveLength(1))
    expect(goldOf(store).items).toHaveLength(1)
  })

  it('shows the gold on the dashboard net worth', async () => {
    const store = mount((s) => <HomePage store={s} />, { router: true })
    seedBank(store)
    seedGold(store)

    expect(store.netWorth).toBe(30_000 + 20 * GOLD_RATES_PER_GRAM[22])
    expect(screen.getByText(/1 investment/)).toBeInTheDocument()
  })
  it('asks a legacy item for a colour when it is next edited', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    // A record saved before the colour field existed.
    act(() => {
      const gold = store.addGold({ name: 'Legacy Gold', currency: 'INR' })
      store.addGoldItem(gold.id, {
        name: 'Old coin',
        form: 'coin',
        karat: 24,
        weightGrams: 8,
        purchaseDate: '',
        purchasePrice: null,
        notes: '',
      })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Edit Old coin' }))
    // Without a colour the save stays disabled until one is chosen.
    const saveBtn = screen.getByRole('button', {
      name: 'Save changes',
    }) as HTMLButtonElement
    expect(saveBtn.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Gold colour *'), {
      target: { value: 'yellow' },
    })
    expect(saveBtn.disabled).toBe(false)
    fireEvent.click(saveBtn)

    await waitFor(() =>
      expect(goldOf(store).items[0].color).toBe('yellow'),
    )
  })

  it('saves an item with a blank identity', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    seedGold(store)

    fireEvent.click(
      screen.getByRole('button', { name: 'Add gold item to Family Gold' }),
    )
    // No identity, no broker, no storage, no photos — just the mandatory
    // weight and colour.
    fireEvent.change(screen.getByLabelText('Gold colour *'), {
      target: { value: 'rose' },
    })
    fireEvent.change(screen.getByLabelText('Weight (grams) *'), {
      target: { value: '5' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))

    await waitFor(() => {
      expect(goldOf(store).items).toHaveLength(2)
    })
    const unnamed = goldOf(store).items[1]
    expect(unnamed.name).toBe('')
    expect(unnamed.color).toBe('rose')
    expect(unnamed.broker).toBe('')
    // The card falls back to a generic label for the unnamed item.
    expect(
      screen.getByRole('button', { name: 'Edit gold item' }),
    ).toBeInTheDocument()
  })
  it('reopens a blank item form on the next explicit open', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    seedGold(store)

    // Add an item and dismiss its toast (the undo window is over).
    fireEvent.click(
      screen.getByRole('button', { name: 'Add gold item to Family Gold' }),
    )
    fireEvent.change(screen.getByLabelText('Gold colour *'), {
      target: { value: 'yellow' },
    })
    fireEvent.change(screen.getByLabelText('Weight (grams) *'), {
      target: { value: '7' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await waitFor(() => {
      expect(goldOf(store).items).toHaveLength(2)
    })

    // The next explicit open is a fresh form, not the previous draft (the
    // draft only survives the undo reopen, which the store holds).
    fireEvent.click(
      screen.getByRole('button', { name: 'Add gold item to Family Gold' }),
    )
    expect(
      (screen.getByLabelText('Weight (grams) *') as HTMLInputElement).value,
    ).toBe('')
  })

  it('undo of an added item reopens the form with its draft even after another form was opened and canceled', async () => {
    const store = mount((s) => <InvestmentsPage store={s} />, { router: true })
    seedBank(store)
    seedGold(store)

    // Add an item with a distinctive draft.
    fireEvent.click(
      screen.getByRole('button', { name: 'Add gold item to Family Gold' }),
    )
    fireEvent.change(screen.getByLabelText('Gold colour *'), {
      target: { value: 'yellow' },
    })
    fireEvent.change(screen.getByLabelText('Weight (grams) *'), {
      target: { value: '7' },
    })
    fireEvent.change(screen.getByLabelText('Item identity'), {
      target: { value: 'Bridal set' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
    await waitFor(() => {
      expect(goldOf(store).items).toHaveLength(2)
    })

    // Open another add form, type a different draft, and cancel it: the
    // saved draft is held by the store, not by the active form.
    fireEvent.click(
      screen.getByRole('button', { name: 'Add gold item to Family Gold' }),
    )
    fireEvent.change(screen.getByLabelText('Weight (grams) *'), {
      target: { value: '9' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // Undo the add: the store rolls back and the form reopens with the
    // submitted draft, not the canceled one and not a fresh form.
    act(() => {
      store.undoNotice(store.notices[0].id)
    })
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Add item' }),
      ).toBeInTheDocument(),
    )
    expect(
      (screen.getByLabelText('Weight (grams) *') as HTMLInputElement).value,
    ).toBe('7')
    expect(
      (screen.getByLabelText('Item identity') as HTMLInputElement).value,
    ).toBe('Bridal set')
    expect(goldOf(store).items).toHaveLength(1)
  })
})
