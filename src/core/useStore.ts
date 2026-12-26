// The store composition root: wires every section's pure logic to React
// state and localStorage. Section logic lives in src/sections/<name>/logic;
// this file only sequences validate → mutate → flush.
import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  DeletedRef,
  Notice,
  ReopenRequest,
  Store,
  StoreApi,
} from './types'
import { createEmptyStore, loadStore, saveStore } from './storage'
import { netWorth } from './netWorth'

import type { AddAccountPayload, CorrectBalancePayload } from '../sections/accounts/types'
import {
  addAccount,
  correctBalance,
  createBalanceCorrection,
  moveAccount,
  removeAccount,
  restoreAccount,
  validateCorrectBalance,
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
  AddManualGainPayload,
  RecordAdvanceTaxPayload,
  UpdateTaxSettingsPayload,
} from '../sections/tax/types'
import {
  createAdvanceTaxPayment,
  createManualGain,
  removeAdvanceTax,
  removeManualGain,
  restoreAdvanceTax,
  restoreManualGain,
  validateAddManualGain,
  validateAdvanceTax,
  validateUpdateTaxSettings,
} from '../sections/tax/logic'

import type {
  AddGoalPayload,
  AdvanceTaxCalculatorInputs,
} from '../sections/tools/types'
import {
  addGoal as addGoalToGoals,
  removeGoal as removeGoalFromList,
  restoreGoal,
  updateGoal as updateGoalInList,
  validateAdvanceTaxCalculatorInputs,
  validateGoal,
} from '../sections/tools/logic'

import type { AddDiaryItemPayload } from '../sections/diary/types'
import {
  addDiaryItem as addDiaryItemToState,
  markDiaryRemindersNotified as markDiaryRemindersNotifiedInState,
  removeDiaryItem as removeDiaryItemFromState,
  restoreDiaryItem,
  updateDiaryItem as updateDiaryItemInState,
  validateDiaryItem,
} from '../sections/diary/logic'

type StorageState = {
  store: Store
  error: string | null
  viewedYearMonth: string // ISO YYYY-MM or '' (empty = "now")
}

// A completed-operation notice plus its undo support: the store snapshot
// pinned at notify time and the reopen request handed to the form layer.
type NoticeEntry = Notice & {
  snapshot: Store | null
  reopen: ReopenRequest | null
  // The commit sequence at notify time. A delete stamped at or after this
  // sequence (the notice's own operation included) happened inside this
  // notice's window, so undoing the notice rolls that delete back and its
  // delete-undo record must be dropped.
  seq: number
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
  // Session-only: the completed-operation notices and their undo support.
  // Each entry pins its own snapshot at notify time, so every notice keeps
  // its own undo for its full 10-second window even when another operation
  // completes in the meantime. preStateRef holds the snapshot taken before
  // the most recent commit; notify pins a copy of it into the new entry.
  const noticesRef = useRef<NoticeEntry[]>([])
  const preStateRef = useRef<Store | null>(null)
  // Monotonic commit counter: a delete stamped at or after a notice's
  // sequence happened inside that notice's window and is rolled back by
  // its undo.
  const seqRef = useRef(0)
  const deletedSeqRef = useRef(0)
  // The reopen request an undo handed to the form layer, awaiting the
  // originating form's consumption (it survives route changes).
  const pendingReopenRef = useRef<ReopenRequest | null>(null)
  const reopenTickRef = useRef(0)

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
      seqRef.current += 1
      stateRef.current = {
        store: { ...stateRef.current.store, ...update(stateRef.current.store) },
        error: null,
        viewedYearMonth: stateRef.current.viewedYearMonth,
      }
      if (deleted !== undefined) {
        deletedRef.current = deleted
        // Stamp the delete so a notice undo can tell whether it happened
        // inside the notice's window.
        if (deleted) deletedSeqRef.current = seqRef.current
      }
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

  // A balance correction: validate against the CURRENT derived balance (the
  // form's figure may be stale), record the correction entry on the account,
  // and let the 10-second notice undo roll it back — like a debt edit, no
  // dedicated undo record.
  const correctBalanceAction = useCallback(
    (id: string, payload: CorrectBalancePayload) => {
      const s = stateRef.current.store
      const account = s.accounts.find((a) => a.id === id)
      if (!account) {
        throw new ValidationError('That account no longer exists.')
      }
      validateCorrectBalance(account, s.actions, s.investments, payload)
      const correction = createBalanceCorrection(
        account,
        s.actions,
        s.investments,
        payload,
      )
      const accounts = correctBalance(s, id, correction)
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
    } else if (deleted.kind === 'manual_gain') {
      store = {
        ...s,
        tax: {
          ...s.tax,
          manualGains: restoreManualGain(
            s.tax.manualGains,
            deleted.item,
            deleted.index,
          ),
        },
      }
    } else if (deleted.kind === 'goal') {
      store = {
        ...s,
        tools: {
          ...s.tools,
          goals: restoreGoal(s.tools.goals, deleted.item, deleted.index),
        },
      }
    } else if (deleted.kind === 'diary_item') {
      store = {
        ...s,
        diary: restoreDiaryItem(s.diary, deleted.item, deleted.index),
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

  // Dismiss the app-level error banner. The error also clears on the next
  // successful commit; this lets the banner be closed on its own.
  const clearErrorAction = useCallback(() => {
    stateRef.current = { ...stateRef.current, error: null }
    flush()
  }, [flush])

  // Show a toast for a just-completed operation. The snapshot for the undo
  // is the one commit() took before the operation this follows, pinned into
  // the entry so later commits cannot redirect it. Delete undos and notices
  // coexist, and several notices can stack: each toast has its own window.
  const notifyAction = useCallback(
    (message: string, reopen?: ReopenRequest) => {
      noticesRef.current = [
        {
          id: newId(),
          message,
          snapshot: preStateRef.current,
          reopen: reopen ?? null,
          seq: seqRef.current,
        },
        ...noticesRef.current,
      ]
      flush()
    },
    [flush],
  )

  const undoNoticeAction = useCallback(
    (id: string): ReopenRequest | null => {
      const entry = noticesRef.current.find((n) => n.id === id)
      if (!entry) return null
      noticesRef.current = noticesRef.current.filter((n) => n.id !== id)
      const pre = entry.snapshot
      if (pre) {
        stateRef.current = {
          ...stateRef.current,
          store: pre,
          error: null,
        }
        // A delete stamped at or after this notice's sequence happened
        // inside its window; the restore rolls it back, so drop the
        // delete-undo record (a delete from before the snapshot is
        // independent and kept).
        if (deletedRef.current && deletedSeqRef.current >= entry.seq) {
          deletedRef.current = null
        }
        if (entry.reopen) {
          // Hand the draft to the form layer; the originating form consumes
          // it on (re)mount, so it survives route changes.
          pendingReopenRef.current = entry.reopen
          reopenTickRef.current += 1
        }
      }
      flush()
      return entry.reopen
    },
    [flush],
  )

  const clearNoticeAction = useCallback(
    (id: string) => {
      noticesRef.current = noticesRef.current.filter((n) => n.id !== id)
      flush()
    },
    [flush],
  )

  // The originating form takes the pending reopen request it matches; a
  // request is consumed exactly once.
  const takeReopenAction = useCallback((form: string) => {
    const req = pendingReopenRef.current
    if (req && req.form === form) {
      pendingReopenRef.current = null
      return req
    }
    return null
  }, [])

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
    noticesRef.current = []
    preStateRef.current = null
    pendingReopenRef.current = null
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

  const addManualGainAction = useCallback(
    (payload: AddManualGainPayload) => {
      try {
        validateAddManualGain(payload)
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          error:
            e instanceof Error ? e.message : 'Could not add the gain.',
        }
        flush()
        return null
      }
      const entry = createManualGain(payload)
      commit((store) => ({
        tax: {
          ...store.tax,
          manualGains: [...store.tax.manualGains, entry],
        },
      }))
      return entry
    },
    [commit, flush],
  )

  const removeManualGainAction = useCallback(
    (id: string) => {
      const manualGains = stateRef.current.store.tax.manualGains
      const item = manualGains.find((g) => g.id === id)
      const index = item ? manualGains.indexOf(item) : -1
      commit(
        () => ({
          tax: {
            ...stateRef.current.store.tax,
            manualGains: removeManualGain(manualGains, id),
          },
        }),
        item ? { kind: 'manual_gain', item, index } : null,
      )
    },
    [commit],
  )

  // The tools section: replacing the whole saved calculator input set is a
  // single save — there is nothing to delete, so no undo record applies.
  const saveAdvanceTaxCalculatorAction = useCallback(
    (inputs: AdvanceTaxCalculatorInputs) => {
      try {
        validateAdvanceTaxCalculatorInputs(inputs)
      } catch (e) {
        stateRef.current = {
          ...stateRef.current,
          error:
            e instanceof Error ? e.message : 'Could not save the inputs.',
        }
        flush()
        return
      }
      commit(() => ({
        tools: { ...stateRef.current.store.tools, advanceTaxCalc: inputs },
      }))
    },
    [commit, flush],
  )

  // The tools section: goal-based investing goals. Add / edit validate
  // through the tools section's pure validator; delete keeps its undo
  // record so a removed goal can be restored.
  const addGoalAction = useCallback(
    (payload: AddGoalPayload) => {
      validateGoal(payload)
      const goals = addGoalToGoals(stateRef.current.store.tools.goals, payload)
      commit(() => ({ tools: { ...stateRef.current.store.tools, goals } }))
      return goals[goals.length - 1]
    },
    [commit],
  )

  const updateGoalAction = useCallback(
    (id: string, payload: AddGoalPayload) => {
      if (!stateRef.current.store.tools.goals.some((g) => g.id === id)) {
        throw new ValidationError('That goal no longer exists.')
      }
      validateGoal(payload)
      const goals = updateGoalInList(stateRef.current.store.tools.goals, id, payload)
      commit(() => ({ tools: { ...stateRef.current.store.tools, goals } }))
    },
    [commit],
  )

  const removeGoalAction = useCallback(
    (id: string) => {
      const s = stateRef.current.store
      const item = s.tools.goals.find((g) => g.id === id)
      const index = item ? s.tools.goals.indexOf(item) : -1
      const goals = removeGoalFromList(s.tools.goals, id)
      commit(
        () => ({ tools: { ...stateRef.current.store.tools, goals } }),
        item ? { kind: 'goal', item, index } : null,
      )
    },
    [commit],
  )

  // The diary section: financial-information notes grouped under template
  // categories, each optionally carrying a reminder. Add / edit validate
  // through the diary section's pure validator; delete keeps its undo
  // record so a removed item can be restored at its original slot.
  const addDiaryItemAction = useCallback(
    (payload: AddDiaryItemPayload) => {
      validateDiaryItem(payload)
      const item = addDiaryItemToState(stateRef.current.store.diary, payload)
      commit(() => ({
        diary: { ...stateRef.current.store.diary, items: item.items },
      }))
      return item.items[item.items.length - 1]
    },
    [commit],
  )

  const updateDiaryItemAction = useCallback(
    (id: string, payload: AddDiaryItemPayload) => {
      if (!stateRef.current.store.diary.items.some((i) => i.id === id)) {
        throw new ValidationError('That diary item no longer exists.')
      }
      validateDiaryItem(payload)
      const diary = updateDiaryItemInState(stateRef.current.store.diary, id, payload)
      commit(() => ({ diary }))
    },
    [commit],
  )

  const removeDiaryItemAction = useCallback(
    (id: string) => {
      const s = stateRef.current.store
      const item = s.diary.items.find((i) => i.id === id)
      const index = item ? s.diary.items.indexOf(item) : -1
      const diary = removeDiaryItemFromState(s.diary, id)
      commit(
        () => ({ diary }),
        item ? { kind: 'diary_item', item, index } : null,
      )
    },
    [commit],
  )

  // The browser-notification sweep marks the reminders it fired so each
  // one never fires twice for the same date.
  const markDiaryRemindersNotifiedAction = useCallback(
    (keys: string[]) => {
      const diary = markDiaryRemindersNotifiedInState(
        stateRef.current.store.diary,
        keys,
      )
      commit(() => ({ diary }))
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
      tools: store.tools,
      diary: store.diary,
      pendingRepeats,
      viewedYearMonth,
      netWorth: nw,
      error: stateRef.current.error,
      lastDeleted: deletedRef.current,
      notices: noticesRef.current,
      reopenTick: reopenTickRef.current,
      refresh: flush,
      clearError: clearErrorAction,
      addAccount: addAccountAction,
      removeAccount: removeAccountAction,
      addAction: addActionAction,
      removeAction: removeActionAction,
      updateAction: updateActionAction,
      moveAccount: moveAccountAction,
      correctBalance: correctBalanceAction,
      undoDelete: undoDeleteAction,
      clearDeleted: clearDeletedAction,
      notify: notifyAction,
      undoNotice: undoNoticeAction,
      clearNotice: clearNoticeAction,
      takeReopen: takeReopenAction,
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
      addManualGain: addManualGainAction,
      removeManualGain: removeManualGainAction,
      saveAdvanceTaxCalculator: saveAdvanceTaxCalculatorAction,
      addGoal: addGoalAction,
      updateGoal: updateGoalAction,
      removeGoal: removeGoalAction,
      addDiaryItem: addDiaryItemAction,
      updateDiaryItem: updateDiaryItemAction,
      removeDiaryItem: removeDiaryItemAction,
      markDiaryRemindersNotified: markDiaryRemindersNotifiedAction,
    }
  } else {
    const o = objRef.current
    o.accounts = store.accounts
    o.actions = store.actions
    o.templates = store.templates
    o.investments = store.investments
    o.debts = store.debts
    o.tax = store.tax
    o.tools = store.tools
    o.diary = store.diary
    o.pendingRepeats = pendingRepeats
    o.viewedYearMonth = viewedYearMonth
    o.netWorth = nw
    o.error = stateRef.current.error
    o.lastDeleted = deletedRef.current
    o.notices = noticesRef.current
    o.reopenTick = reopenTickRef.current
  }
  return objRef.current
}

export type { StoreApi } from './types'
