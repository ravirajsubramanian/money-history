import { useCallback, useEffect, useRef, useState } from 'react'
import { DeletedRef, Store, StoreApi } from './types'
import {
  STORAGE_KEY,
  AddActionPayload,
  AddAccountPayload,
  parseYearMonth,
  validateAddAction,
  validateAddTemplate,
  addAction,
  addAccount,
  createEmptyStore,
  generatePendingRepeats,
  netWorth,
  moveAccount,
  removeAccount,
  hasLinkedRecords,
  removeAction,
  removeTemplate,
  restoreAccount,
  restoreAction,
  restorePendingRepeat,
  restoreTemplate,
  setTemplateStatus,
  createTemplate,
  syncTemplateRepeatMarker,
  updateAction,
  updateTemplate,
  markAsPaid,
  deletePendingRepeat,
  addInvestment,
  addRecurringDeposit,
  validateAddRecurringDeposit,
  recordRDDeposit,
  validateRDDeposit,
  removeRDDeposit,
  restoreRDDeposit,
  addLockInInvestment,
  addRetirementInvestment,
  validateAddLockInInvestment,
  validateAddRetirementInvestment,
  validateAddInvestment,
  removeInvestment,
  restoreInvestment,
  addRealEstate,
  validateAddRealEstate,
  updateRealEstateValue,
  addForeignHolding,
  validateAddForeignHolding,
  updateForeignHoldingValue,
  addBond,
  validateAddBond,
  recordBondTransaction,
  validateBondTransaction,
  removeBondTransaction,
  restoreBondTransaction,
  addGold,
  validateAddGold,
  addGoldItem,
  updateGoldItem,
  sellGoldItem,
  removeGoldItem,
  restoreGoldItem,
  addSecurity,
  validateAddSecurity,
  appendSecurityTransaction,
  recordSecurityTransaction,
  removeSecurityTransaction,
  restoreSecurityTransaction,
  addDebt,
  validateAddDebt,
  removeDebt,
  restoreDebt,
  addDebtPayment,
} from './storeLogic'
import type {
  AddBondPayload,
  AddBondTransactionPayload,
  AddDebtPayload,
  AddDebtPaymentPayload,
  AddForeignHoldingPayload,
  AddGoldPayload,
  AddGoldItemPayload,
  AddInvestmentPayload,
  AddLockInInvestmentPayload,
  AddRDDepositPayload,
  AddRecurringDepositPayload,
  AddRetirementInvestmentPayload,
  AddRealEstatePayload,
  AddSecurityPayload,
  AddSecurityTransactionPayload,
  AddTemplatePayload,
  BondTransaction,
  CashFlowTemplateStatus,
  GoldItem,
  PendingRepeat,
  RDDeposit,
  SellGoldItemPayload,
} from './types'

type StorageState = {
  store: Store
  error: string | null
  viewedYearMonth: string // ISO YYYY-MM or '' (empty = "now")
}

const loadStore = (): Store => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createEmptyStore()
    const parsed = JSON.parse(raw) as Partial<Store>
    return {
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      actions: Array.isArray(parsed.actions) ? parsed.actions : [],
      templates: Array.isArray(parsed.templates) ? parsed.templates : [],
      investments: Array.isArray(parsed.investments) ? parsed.investments : [],
      debts: Array.isArray(parsed.debts) ? parsed.debts : [],
    }
  } catch {
    return createEmptyStore()
  }
}

export const useStore = (_mountKey: number = 0): StoreApi => {
  const [, setTick] = useState(0)
  const stateRef = useRef<StorageState>({
    store: loadStore(),
    error: null,
    viewedYearMonth: '',
  })
  // Session-only: the last destructive operation, for the undo toast.
  const deletedRef = useRef<DeletedRef | null>(null)

  // Persist to localStorage whenever the store changes.
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(stateRef.current.store),
      )
    } catch {
      // localStorage unavailable (private mode, quota). Keep in-memory only.
    }
  })

  const flush = useCallback(() => {
    setTick((t) => t + 1)
  }, [])

  const advanceMonth = useCallback(
    (yearMonth: string) => {
      stateRef.current = {
        ...stateRef.current,
        viewedYearMonth: yearMonth,
      }
      flush()
    },
    [flush],
  )

  const addAccountAction = useCallback(
    (payload: AddAccountPayload) => {
      const account = addAccount(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          accounts: [...stateRef.current.store.accounts, account],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return account
    },
    [flush],
  )

  const removeAccountAction = useCallback(
    (id: string) => {
      // Recheck links immediately before deleting so a restored action from a
      // previous Undo can't leave a dangling reference.
      if (hasLinkedRecords(stateRef.current.store, id)) {
        return
      }
      const accounts = stateRef.current.store.accounts
      const item = accounts.find((a) => a.id === id)
      const index = item ? accounts.indexOf(item) : -1
      deletedRef.current =
        item ? { kind: 'account', item, index } : null
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          accounts: removeAccount(stateRef.current.store, id),
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const addActionAction = useCallback(
    (payload: AddActionPayload) => {
      validateAddAction(stateRef.current.store, payload)
      const action = addAction(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          actions: [...stateRef.current.store.actions, action],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return action
    },
    [flush],
  )

  const removeActionAction = useCallback(
    (id: string) => {
      const item = stateRef.current.store.actions.find((a) => a.id === id)
      deletedRef.current = item ? { kind: 'action', item } : null
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          actions: removeAction(stateRef.current.store, id),
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const updateActionAction = useCallback(
    (id: string, payload: AddActionPayload) => {
      validateAddAction(stateRef.current.store, payload)
      const actions = updateAction(stateRef.current.store, id, payload)
      const updated = actions.find((a) => a.id === id)
      const templates = updated
        ? syncTemplateRepeatMarker(stateRef.current.store, updated)
        : stateRef.current.store.templates
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          actions,
          templates,
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const moveAccountAction = useCallback(
    (id: string, direction: 'up' | 'down') => {
      const accounts = moveAccount(stateRef.current.store, id, direction)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          accounts,
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const undoDeleteAction = useCallback(() => {
    const deleted = deletedRef.current
    if (!deleted) return
    const s = stateRef.current.store
    if (deleted.kind === 'transaction') {
      // Restoring can re-enable a redeem that a later transaction already
      // cleared; validate before consuming the undo item so the user can
      // still act on it instead of ending up with an invalid holding.
      try {
        const investments = restoreSecurityTransaction(
          s,
          deleted.investmentId,
          deleted.item,
          deleted.index,
        )
        deletedRef.current = null
        stateRef.current = {
          store: { ...s, investments },
          error: null,
          viewedYearMonth: stateRef.current.viewedYearMonth,
        }
        flush()
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          store: s,
          error: e instanceof Error ? e.message : 'Could not undo the transaction.',
        }
        flush()
      }
      return
    }
    deletedRef.current = null
    let store = s
    if (deleted.kind === 'action') {
      store = { ...s, actions: restoreAction(s, deleted.item) }
    } else if (deleted.kind === 'account') {
      store = { ...s, accounts: restoreAccount(s, deleted.item, deleted.index) }
    } else if (deleted.kind === 'template') {
      store = { ...s, templates: restoreTemplate(s, deleted.item) }
    } else if (deleted.kind === 'investment') {
      store = { ...s, investments: restoreInvestment(s, deleted.item) }
    } else if (deleted.kind === 'bond_transaction') {
      store = {
        ...s,
        investments: restoreBondTransaction(
          s,
          deleted.investmentId,
          deleted.item,
          deleted.index,
        ),
      }
    } else if (deleted.kind === 'rd_deposit') {
      store = {
        ...s,
        investments: restoreRDDeposit(
          s,
          deleted.investmentId,
          deleted.item,
          deleted.index,
        ),
      }
    } else if (deleted.kind === 'gold_item') {
      store = {
        ...s,
        investments: restoreGoldItem(
          s,
          deleted.investmentId,
          deleted.item,
          deleted.index,
        ),
      }
    } else if (deleted.kind === 'debt') {
      store = { ...s, debts: restoreDebt(s, deleted.item, deleted.index) }
    } else {
      store = { ...s, templates: restorePendingRepeat(s, deleted.item) }
    }
    stateRef.current = {
      store,
      error: null,
      viewedYearMonth: stateRef.current.viewedYearMonth,
    }
    flush()
  }, [flush])

  const clearDeletedAction = useCallback(() => {
    deletedRef.current = null
    flush()
  }, [flush])

  const createTemplateAction = useCallback(
    (payload: AddTemplatePayload) => {
      validateAddTemplate(stateRef.current.store, payload)
      const template = createTemplate(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          templates: [...stateRef.current.store.templates, template],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return template
    },
    [flush],
  )

  const updateTemplateAction = useCallback(
    (id: string, payload: AddTemplatePayload) => {
      const templates = updateTemplate(stateRef.current.store, id, payload)
      stateRef.current = {
        ...stateRef.current,
        store: { ...stateRef.current.store, templates },
        error: null,
      }
      flush()
    },
    [flush],
  )

  const markAsPaidAction = useCallback(
    (repeat: PendingRepeat) => {
      try {
        validateAddAction(stateRef.current.store, {
          type: repeat.type,
          date: repeat.date,
          amount: repeat.amount,
          currency: repeat.currency,
          accountIdFrom: repeat.accountIdFrom,
          accountIdTo: repeat.accountIdTo,
          sourceLabel: repeat.sourceLabel,
          payee: repeat.payee,
          notes: repeat.notes,
          status: 'auto',
        })
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          error: e instanceof Error ? e.message : 'Could not record payment.',
        }
        flush()
        return null
      }
      const { action, templates } = markAsPaid(stateRef.current.store, repeat)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          actions: [...stateRef.current.store.actions, action],
          templates,
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return action
    },
    [flush],
  )

  const deletePendingRepeatAction = useCallback(
    (repeat: PendingRepeat) => {
      const templates = deletePendingRepeat(
        stateRef.current.store,
        repeat,
      )
      deletedRef.current = { kind: 'repeat', item: repeat }
      stateRef.current = {
        store: { ...stateRef.current.store, templates },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const setTemplateStatusAction = useCallback(
    (id: string, status: CashFlowTemplateStatus) => {
      const templates = setTemplateStatus(
        stateRef.current.store,
        id,
        status,
      )
      stateRef.current = {
        store: { ...stateRef.current.store, templates },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const removeTemplateAction = useCallback(
    (id: string) => {
      const item = stateRef.current.store.templates.find((t) => t.id === id)
      const templates = removeTemplate(stateRef.current.store, id)
      deletedRef.current = item ? { kind: 'template', item } : null
      stateRef.current = {
        store: { ...stateRef.current.store, templates },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const resetStore = useCallback(() => {
    deletedRef.current = null
    stateRef.current = {
      store: createEmptyStore(),
      error: null,
      viewedYearMonth: '',
    }
    flush()
  }, [flush])

  const addInvestmentAction = useCallback(
    (payload: AddInvestmentPayload) => {
      validateAddInvestment(stateRef.current.store, payload)
      const investment = addInvestment(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: [...stateRef.current.store.investments, investment],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return investment
    },
    [flush],
  )

  const removeInvestmentAction = useCallback(
    (id: string) => {
      const item = stateRef.current.store.investments.find(
        (inv) => inv.id === id,
      )
      deletedRef.current = item ? { kind: 'investment', item } : null
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: removeInvestment(stateRef.current.store, id),
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const addRecurringDepositAction = useCallback(
    (payload: AddRecurringDepositPayload) => {
      validateAddRecurringDeposit(stateRef.current.store, payload)
      const investment = addRecurringDeposit(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: [...stateRef.current.store.investments, investment],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return investment
    },
    [flush],
  )

  const recordRDDepositAction = useCallback(
    (investmentId: string, payload: AddRDDepositPayload) => {
      validateRDDeposit(stateRef.current.store, investmentId, payload)
      const deposit = recordRDDeposit(
        stateRef.current.store,
        investmentId,
        payload,
      )
      const investments = stateRef.current.store.investments.map((inv) =>
        inv.id === investmentId && inv.type === 'recurring_deposit'
          ? { ...inv, deposits: [...inv.deposits, deposit] }
          : inv,
      )
      stateRef.current = {
        store: { ...stateRef.current.store, investments },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return deposit
    },
    [flush],
  )

  const removeRDDepositAction = useCallback(
    (investmentId: string, depositId: string) => {
      const inv = stateRef.current.store.investments.find(
        (i) => i.id === investmentId,
      )
      let item: RDDeposit | undefined
      let index = -1
      if (inv && inv.type === 'recurring_deposit') {
        index = inv.deposits.findIndex((d) => d.id === depositId)
        if (index >= 0) item = inv.deposits[index]
      }
      deletedRef.current =
        item !== undefined
          ? { kind: 'rd_deposit', investmentId, item, index }
          : null
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: removeRDDeposit(
            stateRef.current.store,
            investmentId,
            depositId,
          ),
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const addLockInInvestmentAction = useCallback(
    (payload: AddLockInInvestmentPayload) => {
      validateAddLockInInvestment(stateRef.current.store, payload)
      const investment = addLockInInvestment(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: [...stateRef.current.store.investments, investment],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return investment
    },
    [flush],
  )

  const addRetirementInvestmentAction = useCallback(
    (payload: AddRetirementInvestmentPayload) => {
      validateAddRetirementInvestment(stateRef.current.store, payload)
      const investment = addRetirementInvestment(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: [...stateRef.current.store.investments, investment],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return investment
    },
    [flush],
  )

  const addBondAction = useCallback(
    (payload: AddBondPayload) => {
      validateAddBond(stateRef.current.store, payload)
      const bond = addBond(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: [...stateRef.current.store.investments, bond],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return bond
    },
    [flush],
  )

  const recordBondTransactionAction = useCallback(
    (investmentId: string, payload: AddBondTransactionPayload) => {
      validateBondTransaction(stateRef.current.store, investmentId, payload)
      const transaction = recordBondTransaction(
        stateRef.current.store,
        investmentId,
        payload,
      )
      const investments = stateRef.current.store.investments.map((inv) =>
        inv.id === investmentId && inv.type === 'bond'
          ? {
              ...inv,
              transactions: [...inv.transactions, transaction],
            }
          : inv,
      )
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments,
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return transaction
    },
    [flush],
  )

  const removeBondTransactionAction = useCallback(
    (investmentId: string, transactionId: string) => {
      const inv = stateRef.current.store.investments.find(
        (i) => i.id === investmentId,
      )
      let item: BondTransaction | undefined
      let index = -1
      if (inv && inv.type === 'bond') {
        index = inv.transactions.findIndex((t) => t.id === transactionId)
        if (index >= 0) item = inv.transactions[index]
      }
      deletedRef.current =
        item !== undefined
          ? { kind: 'bond_transaction', investmentId, item, index }
          : null
      const investments = removeBondTransaction(
        stateRef.current.store,
        investmentId,
        transactionId,
      )
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments,
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const addGoldAction = useCallback(
    (payload: AddGoldPayload) => {
      validateAddGold(stateRef.current.store, payload)
      const investment = addGold(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: [...stateRef.current.store.investments, investment],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return investment
    },
    [flush],
  )

  const addGoldItemAction = useCallback(
    (investmentId: string, payload: AddGoldItemPayload) => {
      const item = addGoldItem(stateRef.current.store, investmentId, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: stateRef.current.store.investments.map((inv) =>
            inv.id === investmentId && inv.type === 'gold'
              ? { ...inv, items: [...inv.items, item] }
              : inv,
          ),
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return item
    },
    [flush],
  )

  const updateGoldItemAction = useCallback(
    (investmentId: string, itemId: string, payload: AddGoldItemPayload) => {
      const updated = updateGoldItem(
        stateRef.current.store,
        investmentId,
        itemId,
        payload,
      )
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: stateRef.current.store.investments.map((inv) =>
            inv.id === investmentId && inv.type === 'gold'
              ? {
                  ...inv,
                  items: inv.items.map((it) =>
                    it.id === itemId ? updated : it,
                  ),
                }
              : inv,
          ),
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return updated
    },
    [flush],
  )

  const sellGoldItemAction = useCallback(
    (investmentId: string, itemId: string, payload: SellGoldItemPayload) => {
      const sale = sellGoldItem(
        stateRef.current.store,
        investmentId,
        itemId,
        payload,
      )
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: stateRef.current.store.investments.map((inv) =>
            inv.id === investmentId && inv.type === 'gold'
              ? {
                  ...inv,
                  items: inv.items.map((it) =>
                    it.id === itemId ? { ...it, sold: sale } : it,
                  ),
                }
              : inv,
          ),
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return sale
    },
    [flush],
  )

  const removeGoldItemAction = useCallback(
    (investmentId: string, itemId: string) => {
      const inv = stateRef.current.store.investments.find(
        (i) => i.id === investmentId,
      )
      let item: GoldItem | undefined
      let index = -1
      if (inv && inv.type === 'gold') {
        index = inv.items.findIndex((it) => it.id === itemId)
        if (index >= 0) item = inv.items[index]
      }
      deletedRef.current =
        item !== undefined
          ? { kind: 'gold_item', investmentId, item, index }
          : null
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: removeGoldItem(
            stateRef.current.store,
            investmentId,
            itemId,
          ),
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const addSecurityAction = useCallback(
    (payload: AddSecurityPayload) => {
      validateAddSecurity(stateRef.current.store, payload)
      const investment = addSecurity(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: [...stateRef.current.store.investments, investment],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return investment
    },
    [flush],
  )

  const addRealEstateAction = useCallback(
    (payload: AddRealEstatePayload) => {
      validateAddRealEstate(stateRef.current.store, payload)
      const investment = addRealEstate(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: [...stateRef.current.store.investments, investment],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return investment
    },
    [flush],
  )

  const updateRealEstateValueAction = useCallback(
    (id: string, currentValue: number) => {
      try {
        const investments = updateRealEstateValue(
          stateRef.current.store,
          id,
          currentValue,
        )
        stateRef.current = {
          store: { ...stateRef.current.store, investments },
          error: null,
          viewedYearMonth: stateRef.current.viewedYearMonth,
        }
        flush()
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          error: e instanceof Error ? e.message : 'Could not update value.',
        }
        flush()
      }
    },
    [flush],
  )

  const addForeignHoldingAction = useCallback(
    (payload: AddForeignHoldingPayload) => {
      validateAddForeignHolding(stateRef.current.store, payload)
      const investment = addForeignHolding(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: [...stateRef.current.store.investments, investment],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return investment
    },
    [flush],
  )

  const updateForeignHoldingValueAction = useCallback(
    (id: string, currentValue: number) => {
      try {
        const investments = updateForeignHoldingValue(
          stateRef.current.store,
          id,
          currentValue,
        )
        stateRef.current = {
          store: { ...stateRef.current.store, investments },
          error: null,
          viewedYearMonth: stateRef.current.viewedYearMonth,
        }
        flush()
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          error: e instanceof Error ? e.message : 'Could not update value.',
        }
        flush()
      }
    },
    [flush],
  )

  const addDebtAction = useCallback(
    (payload: AddDebtPayload) => {
      validateAddDebt(stateRef.current.store, payload)
      const debt = addDebt(stateRef.current.store, payload)
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          debts: [...stateRef.current.store.debts, debt],
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return debt
    },
    [flush],
  )

  const recordSecurityTransactionAction = useCallback(
    (investmentId: string, payload: AddSecurityTransactionPayload) => {
      try {
        const transaction = recordSecurityTransaction(
          stateRef.current.store,
          investmentId,
          payload,
        )
        stateRef.current = {
          store: {
            ...stateRef.current.store,
            investments: appendSecurityTransaction(
              stateRef.current.store,
              investmentId,
              transaction,
            ),
          },
          error: null,
          viewedYearMonth: stateRef.current.viewedYearMonth,
        }
        flush()
        return transaction
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          error: e instanceof Error ? e.message : 'Could not record transaction.',
        }
        flush()
        return null
      }
    },
    [flush],
  )

  const removeDebtAction = useCallback(
    (id: string) => {
      const debts = stateRef.current.store.debts
      const item = debts.find((d) => d.id === id)
      const index = item ? debts.indexOf(item) : -1
      deletedRef.current = item ? { kind: 'debt', item, index } : null
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          debts: removeDebt(stateRef.current.store, id),
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const removeSecurityTransactionAction = useCallback(
    (investmentId: string, transactionId: string) => {
      const inv = stateRef.current.store.investments.find(
        (i) => i.id === investmentId,
      )
      const tx =
        inv && (inv.type === 'stock' || inv.type === 'mutual_fund')
          ? inv.transactions.find((t) => t.id === transactionId)
          : undefined
      const txIndex =
        tx && inv && (inv.type === 'stock' || inv.type === 'mutual_fund')
          ? inv.transactions.indexOf(tx)
          : -1
      deletedRef.current = tx
        ? { kind: 'transaction', investmentId, index: txIndex, item: tx }
        : null
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          investments: removeSecurityTransaction(
            stateRef.current.store,
            investmentId,
            transactionId,
          ),
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
    },
    [flush],
  )

  const addDebtPaymentAction = useCallback(
    (debtId: string, payload: AddDebtPaymentPayload) => {
      const payment = addDebtPayment(stateRef.current.store, debtId, payload)
      const debts = stateRef.current.store.debts.map((d) =>
        d.id === debtId ? { ...d, payments: [...d.payments, payment] } : d,
      )
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          debts,
        },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      flush()
      return payment
    },
    [flush],
  )

  const store = stateRef.current.store
  const accounts = store.accounts
  const actions = store.actions
  const templates = store.templates
  const investments = store.investments
  const debts = store.debts

  const { year: parsedYear, month: parsedMonth } = parseYearMonth(
    stateRef.current.viewedYearMonth || '0000-00',
  )
  const { year, month } =
    parsedYear === 0 || parsedMonth === 0
      ? (() => {
          const d = new Date()
          return { year: d.getFullYear(), month: d.getMonth() + 1 }
        })()
      : { year: parsedYear, month: parsedMonth }
  const viewedYearMonth = `${year}-${String(month).padStart(2, '0')}`
  const pendingRepeats = generatePendingRepeats(store, viewedYearMonth)
  const nw = netWorth(store)

  const objRef = useRef<StoreApi>(null!)
  if (!objRef.current) {
    objRef.current = {
      accounts,
      actions,
      templates,
      investments,
      debts,
      pendingRepeats,
      viewedYearMonth,
      netWorth: nw,
      error: stateRef.current.error,
      lastDeleted: deletedRef.current,
      refresh: flush,
      addAccount: addAccountAction,
      removeAccount: removeAccountAction,
      addAction: addActionAction,
      removeAction: removeActionAction,
      updateAction: updateActionAction,
      moveAccount: moveAccountAction,
      undoDelete: undoDeleteAction,
      clearDeleted: clearDeletedAction,
      createTemplate: createTemplateAction,
      updateTemplate: updateTemplateAction,
      markAsPaid: markAsPaidAction,
      deletePendingRepeat: deletePendingRepeatAction,
      setTemplateStatus: setTemplateStatusAction,
      removeTemplate: removeTemplateAction,
      advanceMonth: advanceMonth,
      reset: resetStore,
      addInvestment: addInvestmentAction,
      addRecurringDeposit: addRecurringDepositAction,
      recordRDDeposit: recordRDDepositAction,
      removeRDDeposit: removeRDDepositAction,
      addLockInInvestment: addLockInInvestmentAction,
      addRetirementInvestment: addRetirementInvestmentAction,
      removeInvestment: removeInvestmentAction,
      addRealEstate: addRealEstateAction,
      updateRealEstateValue: updateRealEstateValueAction,
      addForeignHolding: addForeignHoldingAction,
      updateForeignHoldingValue: updateForeignHoldingValueAction,
      addBond: addBondAction,
      recordBondTransaction: recordBondTransactionAction,
      removeBondTransaction: removeBondTransactionAction,
      addGold: addGoldAction,
      addGoldItem: addGoldItemAction,
      updateGoldItem: updateGoldItemAction,
      sellGoldItem: sellGoldItemAction,
      removeGoldItem: removeGoldItemAction,
      addSecurity: addSecurityAction,
      recordSecurityTransaction: recordSecurityTransactionAction,
      removeSecurityTransaction: removeSecurityTransactionAction,
      addDebt: addDebtAction,
      removeDebt: removeDebtAction,
      addDebtPayment: addDebtPaymentAction,
    }
  } else {
    const o = objRef.current
    o.accounts = accounts
    o.actions = actions
    o.templates = templates
    o.investments = investments
    o.debts = debts
    o.pendingRepeats = pendingRepeats
    o.viewedYearMonth = viewedYearMonth
    o.netWorth = nw
    o.error = stateRef.current.error
    o.lastDeleted = deletedRef.current
  }
  return objRef.current
}

export type { StoreApi } from './types'
export type { Account, Action, Store } from './types'
