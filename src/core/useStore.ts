// The store composition root: wires every section's pure logic to React
// state and localStorage. Section logic lives in src/sections/<name>/logic;
// this file only sequences validate → mutate → flush.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { DeletedRef, Notice, Store, StoreApi } from './types'
import { createEmptyStore, loadStore, saveStore } from './storage'
import { netWorth } from './netWorth'

import type { AddAccountPayload } from '../sections/accounts/types'
import {
  addAccount,
  moveAccount,
  removeAccount,
  restoreAccount,
} from '../sections/accounts/logic'

import type { AddActionPayload } from '../sections/cash-flow/types'
import {
  addAction,
  removeAction,
  restoreAction,
  updateAction,
  validateAddAction,
} from '../sections/cash-flow/logic'

import type {
  AddTemplatePayload,
  CashFlowTemplateStatus,
  PendingRepeat,
} from '../sections/templates/types'
import {
  createTemplate,
  deletePendingRepeat,
  generatePendingRepeats,
  markAsPaid,
  removeTemplate,
  restorePendingRepeat,
  restoreTemplate,
  setTemplateStatus,
  syncTemplateRepeatMarker,
  updateTemplate,
  validateAddTemplate,
  autoRecordDueActions,
} from '../sections/templates/logic'

import type {
  AddDebtPayload,
  AddDebtPaymentPayload,
} from '../sections/debts/types'
import {
  addDebt,
  addDebtPayment,
  findPaymentForAction,
  removeDebt,
  restoreDebt,
  updateDebt,
  updateLoanRepaymentPayment,
  validateAddDebt,
  validateAddDebtPayment,
  validateUpdateDebt,
} from '../sections/debts/logic'

import {
  removeInvestment,
  renameInvestment,
  restoreInvestment,
  validateRenameInvestment,
} from '../sections/investments/logic'

import type { AddInvestmentPayload } from '../sections/investments/fixed-deposit/types'
import {
  addInvestment,
  updateInvestment,
  validateAddInvestment,
} from '../sections/investments/fixed-deposit/logic'

import type {
  AddRDDepositPayload,
  AddRecurringDepositPayload,
  RDDeposit,
} from '../sections/investments/recurring-deposit/types'
import {
  addRecurringDeposit,
  recordRDDeposit,
  removeRDDeposit,
  restoreRDDeposit,
  updateRecurringDeposit,
  validateAddRecurringDeposit,
  validateRDDeposit,
} from '../sections/investments/recurring-deposit/logic'

import type {
  AddBondPayload,
  AddBondTransactionPayload,
  BondTransaction,
} from '../sections/investments/bonds/types'
import {
  addBond,
  recordBondTransaction,
  removeBondTransaction,
  restoreBondTransaction,
  validateAddBond,
  validateBondTransaction,
} from '../sections/investments/bonds/logic'

import type {
  AddSecurityPayload,
  AddSecurityTransactionPayload,
} from '../sections/investments/securities/types'
import {
  addSecurity,
  appendSecurityTransaction,
  createSipPurchase,
  findSipPurchase,
  hasSipPurchase,
  recordSecurityTransaction,
  removeSecurityTransaction,
  removeSecurityTransactionError,
  restoreSecurityTransaction,
  validateAddSecurity,
} from '../sections/investments/securities/logic'
import { ValidationError } from '../shared/errors'

import type {
  AddGoldItemPayload,
  AddGoldPayload,
  GoldItem,
  SellGoldItemPayload,
} from '../sections/investments/gold/types'
import {
  addGold,
  addGoldItem,
  removeGoldItem,
  restoreGoldItem,
  sellGoldItem,
  updateGoldItem,
  validateAddGold,
} from '../sections/investments/gold/logic'

import type { AddLockInInvestmentPayload } from '../sections/investments/lock-in/types'
import {
  addLockInInvestment,
  updateLockInInvestment,
  validateAddLockInInvestment,
} from '../sections/investments/lock-in/logic'

import type { AddRetirementInvestmentPayload } from '../sections/investments/retirement/types'
import {
  addRetirementInvestment,
  updateRetirementInvestment,
  validateAddRetirementInvestment,
} from '../sections/investments/retirement/logic'

import type { AddRealEstatePayload } from '../sections/investments/real-estate/types'
import {
  addRealEstate,
  updateRealEstateValue,
  validateAddRealEstate,
} from '../sections/investments/real-estate/logic'

import type { AddForeignHoldingPayload } from '../sections/investments/foreign/types'
import {
  addForeignHolding,
  updateForeignHoldingValue,
  validateAddForeignHolding,
} from '../sections/investments/foreign/logic'

import { parseYearMonth } from '../shared/dates'
import { todayISO } from '../shared/format'
import { newId } from '../shared/ids'
import { hasLinkedRecords } from './links'

import type {
  RecordAdvanceTaxPayload,
  UpdateTaxSettingsPayload,
} from '../sections/tax/types'
import {
  createAdvanceTaxPayment,
  removeAdvanceTax,
  restoreAdvanceTax,
  validateAdvanceTax,
  validateUpdateTaxSettings,
} from '../sections/tax/logic'

type StorageState = {
  store: Store
  error: string | null
  viewedYearMonth: string // ISO YYYY-MM or '' (empty = "now")
}

// Whether a delete-undo record's item is present in the store (by id).
// Used after a snapshot restore: the restore may have re-inserted a record
// that a pending delete-undo still points at, and undoing that delete on
// top would splice a second copy with the same id in.
const deletedRecordExists = (store: Store, deleted: DeletedRef): boolean => {
  const has = (items: { id: string }[] | undefined, id: string): boolean =>
    !!items && items.some((x) => x.id === id)
  switch (deleted.kind) {
    case 'action':
      return has(store.actions, deleted.item.id)
    case 'account':
      return has(store.accounts, deleted.item.id)
    case 'template':
      return has(store.templates, deleted.item.id)
    case 'repeat':
      // Pending repeats are derived, never stored.
      return false
    case 'investment':
      return has(store.investments, deleted.item.id)
    case 'debt':
      return has(store.debts, deleted.item.id)
    case 'advance_tax':
      return has(store.tax.advanceTaxes, deleted.item.id)
    case 'bond_transaction': {
      const inv = store.investments.find((i) => i.id === deleted.investmentId)
      return inv && inv.type === 'bond'
        ? has(inv.transactions, deleted.item.id)
        : false
    }
    case 'rd_deposit': {
      const inv = store.investments.find((i) => i.id === deleted.investmentId)
      return inv && inv.type === 'recurring_deposit'
        ? has(inv.deposits, deleted.item.id)
        : false
    }
    case 'gold_item': {
      const inv = store.investments.find((i) => i.id === deleted.investmentId)
      return inv && inv.type === 'gold'
        ? has(inv.items, deleted.item.id)
        : false
    }
    case 'transaction': {
      const inv = store.investments.find((i) => i.id === deleted.investmentId)
      return inv && (inv.type === 'stock' || inv.type === 'mutual_fund')
        ? has(inv.transactions, deleted.item.id)
        : false
    }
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
  // Session-only: the latest completed-operation notice and its undo
  // support. preStateRef holds the store snapshot taken before the most
  // recent commit; notify pins a copy of it into noticeSnapshotRef so a
  // later commit cannot redirect the undo at the wrong snapshot.
  const noticeRef = useRef<Notice | null>(null)
  const afterUndoRef = useRef<(() => void) | null>(null)
  const preStateRef = useRef<Store | null>(null)
  const noticeSnapshotRef = useRef<Store | null>(null)

  // Persist to localStorage whenever the store changes.
  useEffect(() => {
    saveStore(stateRef.current.store)
  })

  const flush = useCallback(() => {
    setTick((t) => t + 1)
  }, [])

  // Apply a store update, clear the error and re-render. Every section
  // action funnels through here so persistence and re-rendering cannot be
  // forgotten.
  const commit = useCallback(
    (update: (store: Store) => Partial<Store>, deleted?: DeletedRef | null) => {
      // Snapshot the pre-change store (the arrays are never mutated in
      // place) so a notice's undo can restore it.
      preStateRef.current = stateRef.current.store
      stateRef.current = {
        store: { ...stateRef.current.store, ...update(stateRef.current.store) },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      if (deleted !== undefined) deletedRef.current = deleted
      flush()
    },
    [flush],
  )

  // The automatic sweep: on mount, record whatever the active automatic
  // templates (SIPs, donations) owe for the current month once their
  // scheduled day has arrived. Idempotent — a template that already
  // produced an action this month is skipped.
  useEffect(() => {
    const { actions, templates } = autoRecordDueActions(
      stateRef.current.store,
      todayISO(),
    )
    if (actions.length === 0) return
    commit((store) => ({
      actions: [...store.actions, ...actions],
      templates,
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      commit((store) => ({ accounts: [...store.accounts, account] }))
      return account
    },
    [commit],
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
      commit(
        () => ({ accounts: removeAccount(stateRef.current.store, id) }),
        item ? { kind: 'account', item, index } : null,
      )
    },
    [commit],
  )

  const addActionAction = useCallback(
    (payload: AddActionPayload) => {
      validateAddAction(stateRef.current.store, payload)
      const action = addAction(stateRef.current.store, payload)
      commit((store) => ({ actions: [...store.actions, action] }))
      return action
    },
    [commit],
  )

  const removeActionAction = useCallback(
    (id: string) => {
      const s = stateRef.current.store
      const item = s.actions.find((a) => a.id === id)
      // Deleting a SIP whose purchase was already recorded removes the buy
      // transaction too — otherwise the units would keep counting towards net
      // worth after the deduction that bought them is gone. Undo restores
      // both together. The removal is rejected when it would leave the
      // holding's history invalid (e.g. a later redeem drew on these units).
      const purchase =
        item && item.type === 'sip' ? findSipPurchase(s, id) : null
      // A loan repayment carries its debt payment: deleting the action
      // removes the payment too, so the balance and the repayment stay in
      // step. Undo restores both together.
      const debtPayment =
        item && item.type === 'loanRepayment'
          ? findPaymentForAction(s, id)
          : null
      if (purchase) {
        const error = removeSecurityTransactionError(
          s,
          purchase.investmentId,
          purchase.item.id,
        )
        if (error) {
          stateRef.current = {
            ...stateRef.current,
            store: s,
            error: `${error} Delete the fund's transactions first.`,
          }
          flush()
          return
        }
      }
      const investments = purchase
        ? removeSecurityTransaction(s, purchase.investmentId, purchase.item.id)
        : s.investments
      const debts = debtPayment
        ? s.debts.map((d) =>
            d.id !== debtPayment.debtId
              ? d
              : {
                  ...d,
                  payments: d.payments.filter((p) => p.id !== debtPayment.payment.id),
                },
          )
        : s.debts
      commit(
        () => ({
          actions: removeAction(stateRef.current.store, id),
          investments,
          debts,
        }),
        item
          ? {
              kind: 'action',
              item,
              sipPurchase: purchase ?? undefined,
              debtPayment:
                debtPayment
                  ? {
                      debtId: debtPayment.debtId,
                      item: debtPayment.payment,
                      index: debtPayment.index,
                    }
                  : undefined,
            }
          : null,
      )
    },
    [commit, flush],
  )

  const updateActionAction = useCallback(
    (id: string, payload: AddActionPayload) => {
      // A loan repayment's generated debt payment is locked on debt and
      // re-synced on amount/date: the repayment and the payment must never
      // disagree. Checked before validation so a bogus new debt id cannot
      // mask the lock with a "does not exist" error.
      const original = stateRef.current.store.actions.find((a) => a.id === id)
      const linkedPayment =
        original && original.type === 'loanRepayment'
          ? findPaymentForAction(stateRef.current.store, id)
          : null
      if (
        linkedPayment &&
        original &&
        (payload.debtId ?? null) !== (original.debtId ?? null)
      ) {
        throw new ValidationError(
          'The debt of a recorded loan repayment cannot be changed. Delete the action and re-record it.',
        )
      }
      // The edited action's own generated debt payment is excluded from the
      // loan-repayment balance check — its new amount replaces it.
      validateAddAction(stateRef.current.store, payload, id)
      // A SIP whose purchase is already recorded is locked on amount, fund
      // and date: the buy transaction's units were derived from the original
      // amount and dated by the deduction, so changing any of these here
      // would silently desynchronise the deduction from the holding.
      if (
        original &&
        original.type === 'sip' &&
        hasSipPurchase(stateRef.current.store, id) &&
        (original.amount !== payload.amount ||
          original.date !== payload.date ||
          (original.investmentId ?? null) !== (payload.investmentId ?? null))
      ) {
        throw new ValidationError(
          'This SIP purchase is already recorded. Delete the SIP or its purchase first, then edit it.',
        )
      }
      const actions = updateAction(stateRef.current.store, id, payload)
      const updated = actions.find((a) => a.id === id)
      const templates = updated
        ? syncTemplateRepeatMarker(stateRef.current.store, updated)
        : stateRef.current.store.templates
      const debts = linkedPayment
        ? updateLoanRepaymentPayment(
            stateRef.current.store,
            id,
            payload.amount,
            payload.date,
          )
        : stateRef.current.store.debts
      commit(() => ({ actions, templates, debts }))
    },
    [commit],
  )

  const moveAccountAction = useCallback(
    (id: string, direction: 'up' | 'down') => {
      const accounts = moveAccount(stateRef.current.store, id, direction)
      commit(() => ({ accounts }))
    },
    [commit],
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
    if (deleted.kind === 'action' && deleted.debtPayment) {
      // The debt may have been edited between the delete and this undo:
      // its amount or start date could now strand the deleted payment.
      // Validate the payment against the complete current state before
      // restoring either the action or the payment, so a stale restore is
      // refused without consuming the undo record.
      try {
        validateAddDebtPayment(s, deleted.debtPayment.debtId, {
          date: deleted.debtPayment.item.date,
          amount: deleted.debtPayment.item.amount,
          notes: deleted.debtPayment.item.notes,
        })
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          store: s,
          error:
            e instanceof Error
              ? e.message
              : 'Could not undo the repayment.',
          viewedYearMonth: stateRef.current.viewedYearMonth,
        }
        flush()
        return
      }
    }
    deletedRef.current = null
    let store = s
    if (deleted.kind === 'action') {
      if (deleted.sipPurchase) {
        // The purchase was removed alongside the action; restore it at its
        // original index so the prior same-day valuation order comes back.
        // The restore validates the resulting history, same as a restored
        // security transaction.
        try {
          const investments = restoreSecurityTransaction(
            s,
            deleted.sipPurchase.investmentId,
            deleted.sipPurchase.item,
            deleted.sipPurchase.index,
          )
          store = {
            ...s,
            actions: restoreAction(s, deleted.item),
            investments,
          }
        } catch (e) {
          // Keep the undo record so the user can retry after fixing the
          // holding, exactly like the security-transaction restore above.
          deletedRef.current = deleted
          stateRef.current = {
            ...stateRef.current,
            store: s,
            error:
              e instanceof Error
                ? e.message
                : 'Could not undo the SIP and its purchase.',
          }
          flush()
          return
        }
      } else {
        store = { ...s, actions: restoreAction(s, deleted.item) }
      }
      if (deleted.debtPayment) {
        // Restore the loan repayment's debt payment at its original slot.
        // Like the SIP-purchase restore, a payment recorded manually between
        // the delete and the undo may keep a stale part/full kind until it
        // is next edited — an accepted, seconds-wide window.
        const { debtId, item: payment, index } = deleted.debtPayment
        const next = [...store.debts]
        const at = next.find((d) => d.id === debtId)
        if (at) {
          const payments = [...at.payments]
          payments.splice(
            Math.max(0, Math.min(index, payments.length)),
            0,
            payment,
          )
          store = {
            ...store,
            debts: next.map((d) => (d.id === debtId ? { ...d, payments } : d)),
          }
        }
      }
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
      try {
        const investments = restoreRDDeposit(
          s,
          deleted.investmentId,
          deleted.item,
          deleted.index,
        )
        store = { ...s, investments }
      } catch (e) {
        // The term window may have been edited since the deposit was
        // deleted; keep the undo record so the user can retry after
        // fixing the term, exactly like the security-transaction restore.
        deletedRef.current = deleted
        stateRef.current = {
          ...stateRef.current,
          store: s,
          error:
            e instanceof Error
              ? e.message
              : 'Could not undo the deposit.',
          viewedYearMonth: stateRef.current.viewedYearMonth,
        }
        flush()
        return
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
    } else if (deleted.kind === 'advance_tax') {
      store = {
        ...s,
        tax: {
          ...s.tax,
          advanceTaxes: restoreAdvanceTax(
            s.tax.advanceTaxes,
            deleted.item,
            deleted.index,
          ),
        },
      }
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

  // Show a toast for a just-completed operation. The snapshot for the undo
  // is the one commit() took before the operation this follows. Delete
  // undos and notices coexist: each toast has its own window.
  const notifyAction = useCallback(
    (message: string, afterUndo?: () => void) => {
      noticeRef.current = { id: newId(), message }
      afterUndoRef.current = afterUndo ?? null
      // Pin the snapshot commit() just took: this is the state the undo
      // must restore, whatever commits happen before the undo is clicked.
      noticeSnapshotRef.current = preStateRef.current
      flush()
    },
    [flush],
  )

  const undoNoticeAction = useCallback(() => {
    if (!noticeRef.current) return
    const pre = noticeSnapshotRef.current
    if (pre) {
      stateRef.current = {
        ...stateRef.current,
        store: pre,
        error: null,
      }
      // The snapshot restore may have re-inserted a record a pending
      // delete-undo still points at (the delete happened inside the same
      // window). Drop that stale record so a later delete-undo cannot splice
      // a second copy with the same id in.
      if (
        deletedRef.current &&
        deletedRecordExists(stateRef.current.store, deletedRef.current)
      ) {
        deletedRef.current = null
      }
    }
    noticeRef.current = null
    const after = afterUndoRef.current
    afterUndoRef.current = null
    // The snapshot is spent; never leave it around for a later undo to
    // restore by accident.
    preStateRef.current = null
    noticeSnapshotRef.current = null
    flush()
    // Reopen the originating form (add forms refill their draft) after the
    // store has rolled back.
    after?.()
  }, [flush])

  const clearNoticeAction = useCallback(() => {
    noticeRef.current = null
    afterUndoRef.current = null
    preStateRef.current = null
    noticeSnapshotRef.current = null
    flush()
  }, [flush])

  const createTemplateAction = useCallback(
    (payload: AddTemplatePayload) => {
      validateAddTemplate(stateRef.current.store, payload)
      const template = createTemplate(stateRef.current.store, payload)
      commit((store) => ({ templates: [...store.templates, template] }))
      return template
    },
    [commit],
  )

  const updateTemplateAction = useCallback(
    (id: string, payload: AddTemplatePayload) => {
      const templates = updateTemplate(stateRef.current.store, id, payload)
      commit(() => ({ templates }))
    },
    [commit],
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
          debtId: repeat.debtId,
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
      // A loan repayment records its debt payment alongside the action, so
      // one "mark as paid" covers both steps of the repayment. Belt-and-
      // braces: the payment validator is strict, so any rejection becomes a
      // friendly store error instead of an uncaught throw.
      const s = stateRef.current.store
      let debts = s.debts
      if (action.type === 'loanRepayment' && action.debtId) {
        try {
          const payment = addDebtPayment(s, action.debtId, {
            date: action.date,
            amount: action.amount,
            notes: action.notes,
          })
          payment.actionId = action.id
          debts = s.debts.map((d) =>
            d.id !== action.debtId
              ? d
              : { ...d, payments: [...d.payments, payment] },
          )
        } catch (e) {
          stateRef.current = {
            ...stateRef.current,
            store: s,
            error:
              e instanceof Error ? e.message : 'Could not record the repayment.',
            viewedYearMonth: stateRef.current.viewedYearMonth,
          }
          flush()
          return null
        }
      }
      commit(() => ({
        actions: [...s.actions, action],
        templates,
        debts,
      }))
      return action
    },
    [commit, flush],
  )

  const deletePendingRepeatAction = useCallback(
    (repeat: PendingRepeat) => {
      const templates = deletePendingRepeat(
        stateRef.current.store,
        repeat,
      )
      commit(() => ({ templates }), { kind: 'repeat', item: repeat })
    },
    [commit],
  )

  const setTemplateStatusAction = useCallback(
    (id: string, status: CashFlowTemplateStatus) => {
      const templates = setTemplateStatus(
        stateRef.current.store,
        id,
        status,
      )
      commit(() => ({ templates }))
    },
    [commit],
  )

  const removeTemplateAction = useCallback(
    (id: string) => {
      const item = stateRef.current.store.templates.find((t) => t.id === id)
      const templates = removeTemplate(stateRef.current.store, id)
      commit(() => ({ templates }), item ? { kind: 'template', item } : null)
    },
    [commit],
  )

  const resetStore = useCallback(() => {
    deletedRef.current = null
    noticeRef.current = null
    afterUndoRef.current = null
    preStateRef.current = null
    noticeSnapshotRef.current = null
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
      commit((store) => ({ investments: [...store.investments, investment] }))
      return investment
    },
    [commit],
  )

  const updateInvestmentAction = useCallback(
    (id: string, payload: AddInvestmentPayload) => {
      validateAddInvestment(stateRef.current.store, payload)
      const investments = updateInvestment(
        stateRef.current.store,
        id,
        payload,
      )
      commit(() => ({ investments }))
    },
    [commit],
  )

  const removeInvestmentAction = useCallback(
    (id: string) => {
      // A mutual fund that a SIP (action or template) invests in cannot be
      // deleted: the deduction would leave the bank with nothing to invest
      // into and no way to ever record the purchase.
      const s = stateRef.current.store
      const referencedBySip =
        s.actions.some((a) => a.investmentId === id) ||
        s.templates.some((t) => t.investmentId === id)
      if (referencedBySip) {
        stateRef.current = {
          ...stateRef.current,
          store: s,
          error: 'A SIP still invests in this holding — delete or edit those SIPs first.',
        }
        flush()
        return
      }
      const item = s.investments.find(
        (inv) => inv.id === id,
      )
      commit(
        () => ({ investments: removeInvestment(stateRef.current.store, id) }),
        item ? { kind: 'investment', item } : null,
      )
    },
    [commit, flush],
  )

  const addRecurringDepositAction = useCallback(
    (payload: AddRecurringDepositPayload) => {
      validateAddRecurringDeposit(stateRef.current.store, payload)
      const investment = addRecurringDeposit(stateRef.current.store, payload)
      commit((store) => ({ investments: [...store.investments, investment] }))
      return investment
    },
    [commit],
  )

  const updateRecurringDepositAction = useCallback(
    (id: string, payload: AddRecurringDepositPayload) => {
      validateAddRecurringDeposit(stateRef.current.store, payload)
      const investments = updateRecurringDeposit(
        stateRef.current.store,
        id,
        payload,
      )
      commit(() => ({ investments }))
    },
    [commit],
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
      commit(() => ({ investments }))
      return deposit
    },
    [commit],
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
      commit(
        () => ({
          investments: removeRDDeposit(
            stateRef.current.store,
            investmentId,
            depositId,
          ),
        }),
        item !== undefined
          ? { kind: 'rd_deposit', investmentId, item, index }
          : null,
      )
    },
    [commit],
  )

  const addLockInInvestmentAction = useCallback(
    (payload: AddLockInInvestmentPayload) => {
      validateAddLockInInvestment(stateRef.current.store, payload)
      const investment = addLockInInvestment(stateRef.current.store, payload)
      commit((store) => ({ investments: [...store.investments, investment] }))
      return investment
    },
    [commit],
  )

  const updateLockInInvestmentAction = useCallback(
    (id: string, payload: AddLockInInvestmentPayload) => {
      validateAddLockInInvestment(stateRef.current.store, payload)
      const investments = updateLockInInvestment(
        stateRef.current.store,
        id,
        payload,
      )
      commit(() => ({ investments }))
    },
    [commit],
  )

  const addRetirementInvestmentAction = useCallback(
    (payload: AddRetirementInvestmentPayload) => {
      validateAddRetirementInvestment(stateRef.current.store, payload)
      const investment = addRetirementInvestment(stateRef.current.store, payload)
      commit((store) => ({ investments: [...store.investments, investment] }))
      return investment
    },
    [commit],
  )

  const updateRetirementInvestmentAction = useCallback(
    (id: string, payload: AddRetirementInvestmentPayload) => {
      validateAddRetirementInvestment(stateRef.current.store, payload)
      const investments = updateRetirementInvestment(
        stateRef.current.store,
        id,
        payload,
      )
      commit(() => ({ investments }))
    },
    [commit],
  )

  const renameInvestmentAction = useCallback(
    (id: string, name: string) => {
      validateRenameInvestment(stateRef.current.store, id, name)
      const investments = renameInvestment(stateRef.current.store, id, name)
      commit(() => ({ investments }))
    },
    [commit],
  )

  const addBondAction = useCallback(
    (payload: AddBondPayload) => {
      validateAddBond(stateRef.current.store, payload)
      const bond = addBond(stateRef.current.store, payload)
      commit((store) => ({ investments: [...store.investments, bond] }))
      return bond
    },
    [commit],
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
      commit(() => ({ investments }))
      return transaction
    },
    [commit],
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
      const investments = removeBondTransaction(
        stateRef.current.store,
        investmentId,
        transactionId,
      )
      commit(
        () => ({ investments }),
        item !== undefined
          ? { kind: 'bond_transaction', investmentId, item, index }
          : null,
      )
    },
    [commit],
  )

  const addGoldAction = useCallback(
    (payload: AddGoldPayload) => {
      validateAddGold(stateRef.current.store, payload)
      const investment = addGold(stateRef.current.store, payload)
      commit((store) => ({ investments: [...store.investments, investment] }))
      return investment
    },
    [commit],
  )

  const addGoldItemAction = useCallback(
    (investmentId: string, payload: AddGoldItemPayload) => {
      const item = addGoldItem(stateRef.current.store, investmentId, payload)
      commit(() => ({
        investments: stateRef.current.store.investments.map((inv) =>
          inv.id === investmentId && inv.type === 'gold'
            ? { ...inv, items: [...inv.items, item] }
            : inv,
        ),
      }))
      return item
    },
    [commit],
  )

  const updateGoldItemAction = useCallback(
    (investmentId: string, itemId: string, payload: AddGoldItemPayload) => {
      const updated = updateGoldItem(
        stateRef.current.store,
        investmentId,
        itemId,
        payload,
      )
      commit(() => ({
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
      }))
      return updated
    },
    [commit],
  )

  const sellGoldItemAction = useCallback(
    (investmentId: string, itemId: string, payload: SellGoldItemPayload) => {
      const sale = sellGoldItem(
        stateRef.current.store,
        investmentId,
        itemId,
        payload,
      )
      commit(() => ({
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
      }))
      return sale
    },
    [commit],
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
      commit(
        () => ({
          investments: removeGoldItem(
            stateRef.current.store,
            investmentId,
            itemId,
          ),
        }),
        item !== undefined
          ? { kind: 'gold_item', investmentId, item, index }
          : null,
      )
    },
    [commit],
  )

  const addSecurityAction = useCallback(
    (payload: AddSecurityPayload) => {
      validateAddSecurity(stateRef.current.store, payload)
      const investment = addSecurity(stateRef.current.store, payload)
      commit((store) => ({ investments: [...store.investments, investment] }))
      return investment
    },
    [commit],
  )

  const recordSipPurchaseAction = useCallback(
    (actionId: string, nav: number) => {
      try {
        const { investmentId, transaction } = createSipPurchase(
          stateRef.current.store,
          actionId,
          nav,
        )
        const investments = appendSecurityTransaction(
          stateRef.current.store,
          investmentId,
          transaction,
        )
        commit(() => ({ investments }))
        // If the undo record still holds the deletion of this very SIP, its
        // restore would duplicate the purchase just recorded; clear that one
        // record (any unrelated undo record is untouched).
        const deleted = deletedRef.current
        if (
          deleted &&
          deleted.kind === 'action' &&
          deleted.item.id === actionId &&
          deleted.sipPurchase
        ) {
          deletedRef.current = null
        }
        return transaction
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          store: stateRef.current.store,
          error: e instanceof Error ? e.message : 'Could not record the purchase.',
        }
        flush()
        return null
      }
    },
    [commit, flush],
  )

  const addRealEstateAction = useCallback(
    (payload: AddRealEstatePayload) => {
      validateAddRealEstate(stateRef.current.store, payload)
      const investment = addRealEstate(stateRef.current.store, payload)
      commit((store) => ({ investments: [...store.investments, investment] }))
      return investment
    },
    [commit],
  )

  const updateRealEstateValueAction = useCallback(
    (id: string, currentValue: number) => {
      try {
        const investments = updateRealEstateValue(
          stateRef.current.store,
          id,
          currentValue,
        )
        commit(() => ({ investments }))
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          error: e instanceof Error ? e.message : 'Could not update value.',
        }
        flush()
      }
    },
    [commit, flush],
  )

  const addForeignHoldingAction = useCallback(
    (payload: AddForeignHoldingPayload) => {
      validateAddForeignHolding(stateRef.current.store, payload)
      const investment = addForeignHolding(stateRef.current.store, payload)
      commit((store) => ({ investments: [...store.investments, investment] }))
      return investment
    },
    [commit],
  )

  const updateForeignHoldingValueAction = useCallback(
    (id: string, currentValue: number) => {
      try {
        const investments = updateForeignHoldingValue(
          stateRef.current.store,
          id,
          currentValue,
        )
        commit(() => ({ investments }))
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          error: e instanceof Error ? e.message : 'Could not update value.',
        }
        flush()
      }
    },
    [commit, flush],
  )

  const addDebtAction = useCallback(
    (payload: AddDebtPayload) => {
      validateAddDebt(stateRef.current.store, payload)
      const debt = addDebt(stateRef.current.store, payload)
      commit((store) => ({ debts: [...store.debts, debt] }))
      return debt
    },
    [commit],
  )

  const updateDebtAction = useCallback(
    (id: string, payload: AddDebtPayload) => {
      validateUpdateDebt(stateRef.current.store, id, payload)
      const debts = updateDebt(stateRef.current.store, id, payload)
      commit(() => ({ debts }))
    },
    [commit],
  )

  const recordSecurityTransactionAction = useCallback(
    (investmentId: string, payload: AddSecurityTransactionPayload) => {
      try {
        const transaction = recordSecurityTransaction(
          stateRef.current.store,
          investmentId,
          payload,
        )
        commit(() => ({
          investments: appendSecurityTransaction(
            stateRef.current.store,
            investmentId,
            transaction,
          ),
        }))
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
    [commit, flush],
  )

  const removeDebtAction = useCallback(
    (id: string) => {
      // A debt a loan-repayment template or recorded action still references
      // cannot be deleted: the repayment would leave the bank with nothing
      // to repay and no way to record the payment.
      const s = stateRef.current.store
      const referencedByTemplate = s.templates.some(
        (t) => t.debtId === id,
      )
      const referencedByAction = s.actions.some((a) => a.debtId === id)
      if (referencedByTemplate || referencedByAction) {
        stateRef.current = {
          ...stateRef.current,
          store: s,
          error:
            'A loan repayment still references this debt — delete or edit those templates or actions first.',
          viewedYearMonth: stateRef.current.viewedYearMonth,
        }
        flush()
        return
      }
      const debts = s.debts
      const item = debts.find((d) => d.id === id)
      const index = item ? debts.indexOf(item) : -1
      commit(
        () => ({ debts: removeDebt(stateRef.current.store, id) }),
        item ? { kind: 'debt', item, index } : null,
      )
    },
    [commit, flush],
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
      commit(
        () => ({
          investments: removeSecurityTransaction(
            stateRef.current.store,
            investmentId,
            transactionId,
          ),
        }),
        tx
          ? { kind: 'transaction', investmentId, index: txIndex, item: tx }
          : null,
      )
    },
    [commit],
  )

  const addDebtPaymentAction = useCallback(
    (debtId: string, payload: AddDebtPaymentPayload) => {
      const payment = addDebtPayment(stateRef.current.store, debtId, payload)
      commit(() => ({
        debts: stateRef.current.store.debts.map((d) =>
          d.id === debtId ? { ...d, payments: [...d.payments, payment] } : d,
        ),
      }))
      return payment
    },
    [commit],
  )

  const updateTaxSettingsAction = useCallback(
    (payload: UpdateTaxSettingsPayload) => {
      try {
        validateUpdateTaxSettings(payload)
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          error:
            e instanceof Error ? e.message : 'Could not save the settings.',
        }
        flush()
        return
      }
      commit(() => ({
        tax: {
          ...stateRef.current.store.tax,
          regime: payload.regime,
          slabRatePct: payload.slabRatePct,
        },
      }))
    },
    [commit, flush],
  )

  const recordAdvanceTaxAction = useCallback(
    (payload: RecordAdvanceTaxPayload) => {
      try {
        validateAdvanceTax(payload)
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          error:
            e instanceof Error ? e.message : 'Could not record the payment.',
        }
        flush()
        return null
      }
      const payment = createAdvanceTaxPayment(payload)
      commit((store) => ({
        tax: {
          ...store.tax,
          advanceTaxes: [...store.tax.advanceTaxes, payment],
        },
      }))
      return payment
    },
    [commit, flush],
  )

  const removeAdvanceTaxAction = useCallback(
    (id: string) => {
      const advanceTaxes = stateRef.current.store.tax.advanceTaxes
      const item = advanceTaxes.find((p) => p.id === id)
      const index = item ? advanceTaxes.indexOf(item) : -1
      commit(
        () => ({
          tax: {
            ...stateRef.current.store.tax,
            advanceTaxes: removeAdvanceTax(advanceTaxes, id),
          },
        }),
        item ? { kind: 'advance_tax', item, index } : null,
      )
    },
    [commit],
  )

  const store = stateRef.current.store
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
      accounts: store.accounts,
      actions: store.actions,
      templates: store.templates,
      investments: store.investments,
      debts: store.debts,
      tax: store.tax,
      pendingRepeats,
      viewedYearMonth,
      netWorth: nw,
      error: stateRef.current.error,
      lastDeleted: deletedRef.current,
      notice: noticeRef.current,
      refresh: flush,
      addAccount: addAccountAction,
      removeAccount: removeAccountAction,
      addAction: addActionAction,
      removeAction: removeActionAction,
      updateAction: updateActionAction,
      moveAccount: moveAccountAction,
      undoDelete: undoDeleteAction,
      clearDeleted: clearDeletedAction,
      notify: notifyAction,
      undoNotice: undoNoticeAction,
      clearNotice: clearNoticeAction,
      createTemplate: createTemplateAction,
      updateTemplate: updateTemplateAction,
      markAsPaid: markAsPaidAction,
      deletePendingRepeat: deletePendingRepeatAction,
      setTemplateStatus: setTemplateStatusAction,
      removeTemplate: removeTemplateAction,
      advanceMonth: advanceMonth,
      reset: resetStore,
      addInvestment: addInvestmentAction,
      updateInvestment: updateInvestmentAction,
      addRecurringDeposit: addRecurringDepositAction,
      updateRecurringDeposit: updateRecurringDepositAction,
      recordRDDeposit: recordRDDepositAction,
      removeRDDeposit: removeRDDepositAction,
      addLockInInvestment: addLockInInvestmentAction,
      updateLockInInvestment: updateLockInInvestmentAction,
      addRetirementInvestment: addRetirementInvestmentAction,
      updateRetirementInvestment: updateRetirementInvestmentAction,
      removeInvestment: removeInvestmentAction,
      renameInvestment: renameInvestmentAction,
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
      recordSipPurchase: recordSipPurchaseAction,
      addDebt: addDebtAction,
      updateDebt: updateDebtAction,
      removeDebt: removeDebtAction,
      addDebtPayment: addDebtPaymentAction,
      updateTaxSettings: updateTaxSettingsAction,
      recordAdvanceTax: recordAdvanceTaxAction,
      removeAdvanceTax: removeAdvanceTaxAction,
    }
  } else {
    const o = objRef.current
    o.accounts = store.accounts
    o.actions = store.actions
    o.templates = store.templates
    o.investments = store.investments
    o.debts = store.debts
    o.tax = store.tax
    o.pendingRepeats = pendingRepeats
    o.viewedYearMonth = viewedYearMonth
    o.netWorth = nw
    o.error = stateRef.current.error
    o.lastDeleted = deletedRef.current
    o.notice = noticeRef.current
  }
  return objRef.current
}

export type { StoreApi } from './types'
