// Export / import helpers for the whole store, plus CSV export for cash flow.
// Pure functions — the UI handles file download/upload.

import { EXTERNAL_TARGET, isValidAmountFor } from './storeLogic'
import type { ActionType, Store } from './types'

const download = (filename: string, text: string, mime: string) => {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export const downloadJson = (store: Store, filename: string) =>
  download(filename, JSON.stringify(store, null, 2), 'application/json')

// Neutralise spreadsheet formula injection: values that begin with =, +, -, @
// (or a tab / carriage return followed by one) are interpreted as formulas by
// Excel/Sheets. Prefix a leading single-quote so they export as literal text,
// then apply the normal CSV quoting / quote-doubling rules.
const neutralizeFormula = (value: string): string => {
  if (/^[\t\r]/.test(value)) {
    // Leading whitespace/control char: strip it so a formula prefix can't hide.
    value = value.replace(/^[\t\r]+/, '')
  }
  if (/^[=+\-@]/.test(value)) {
    return `'${value}`
  }
  return value
}

const csvEscape = (value: string): string => {
  const safe = neutralizeFormula(value)
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

// One row per action. Account ids are resolved to names where possible.
// New columns are appended at the end so older exports stay parseable.
export const buildCsv = (store: Store): string => {
  const nameOf = (id: string | null): string => {
    if (!id) return ''
    const acct = store.accounts.find((a) => a.id === id)
    return acct ? acct.name : id
  }
  const header = 'date,type,amount,currency,from,to,source,notes,status,payee'
  const rows = store.actions.map((a) =>
    [
      a.date,
      a.type,
      String(a.amount),
      a.currency,
      csvEscape(nameOf(a.accountIdFrom)),
      csvEscape(nameOf(a.accountIdTo)),
      csvEscape(a.sourceLabel),
      csvEscape(a.notes),
      a.status,
      csvEscape(a.payee ?? ''),
    ].join(','),
  )
  return [header, ...rows].join('\n')
}

export const downloadCsv = (store: Store, filename: string) =>
  download(filename, buildCsv(store), 'text/csv')

export type ImportResult =
  | { ok: true; store: Store }
  | { ok: false; error: string }

// Parse and lightly validate a previously-exported JSON backup. Unknown extra
// fields are tolerated; missing/malformed core arrays are rejected.
export const parseStoreJson = (text: string): ImportResult => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Unexpected file shape.' }
  }
  const obj = parsed as Record<string, unknown>
  const { accounts, actions, templates } = obj
  if (!Array.isArray(accounts) || !Array.isArray(actions) || !Array.isArray(templates)) {
    return {
      ok: false,
      error: 'Missing accounts, actions or templates array.',
    }
  }
  // Investments were added after the first backup format; treat a missing
  // array as an empty list so older backups still import.
  const investmentsRaw =
    obj.investments === undefined ? [] : obj.investments
  if (!Array.isArray(investmentsRaw)) {
    return { ok: false, error: 'Investments is malformed.' }
  }
  const accountOk = accounts.every(
    (a) => a && typeof a === 'object' && typeof (a as { id?: unknown }).id === 'string' && typeof (a as { name?: unknown }).name === 'string',
  )
  if (!accountOk) {
    return { ok: false, error: 'One or more accounts is malformed.' }
  }

  // References must resolve to real accounts, so an imported backup can't
  // leave dangling action/template references.
  const accountIds = new Set(
    accounts.map((a) => (a as { id: unknown }).id as string),
  )

  const accountRefOk = (v: unknown): boolean =>
    v === null || (typeof v === 'string' && accountIds.has(v))

  // Map account id -> accountType so we can enforce that credit bills target a
  // credit-card account — the same rule the app enforces when recording one —
  // so a hand-edited backup can't smuggle in a bill against a savings account.
  const accountTypeById = new Map<string, unknown>()
  for (const a of accounts) {
    const acct = a as { id?: unknown; accountType?: unknown }
    if (typeof acct.id === 'string') {
      accountTypeById.set(acct.id, acct.accountType)
    }
  }

  const creditBillTargetOk = (v: { type?: unknown; accountIdTo?: unknown }) => {
    if (v.type !== 'creditBill') return true
    const toId = v.accountIdTo
    return (
      typeof toId === 'string' && accountTypeById.get(toId) === 'credit_card'
    )
  }

  // An action or template's two account references, checked against its type.
  // A payment pays an external payee: a real source account (the money leaves
  // it), no destination account, and a payee name. Every other type must
  // reference real accounts (a salary has no source account).
  const refsOk = (v: {
    type?: unknown
    accountIdFrom?: unknown
    accountIdTo?: unknown
    payee?: unknown
  }): boolean => {
    if (v.type === 'payment') {
      return (
        typeof v.payee === 'string' &&
        v.payee.trim() !== '' &&
        accountRefOk(v.accountIdFrom) &&
        v.accountIdTo === EXTERNAL_TARGET
      )
    }
    return accountRefOk(v.accountIdTo) && accountRefOk(v.accountIdFrom)
  }

  // Amounts must be positive — except credit-card bills, which are recorded
  // as negative amounts (the bill drives the card's balance into debt).
  const amountOk = (v: unknown, type: unknown) =>
    typeof v === 'number' && isValidAmountFor(type as ActionType, v)

  const actionOk = actions.every(
    (a) =>
      a &&
      typeof a === 'object' &&
      typeof (a as { id?: unknown }).id === 'string' &&
      amountOk((a as { amount?: unknown }).amount, (a as { type?: unknown }).type) &&
      creditBillTargetOk(a as { type?: unknown; accountIdTo?: unknown }) &&
      refsOk(a as { type?: unknown; accountIdFrom?: unknown; accountIdTo?: unknown; payee?: unknown }),
  )
  if (!actionOk) {
    return { ok: false, error: 'One or more actions is malformed.' }
  }

  const templateOk = templates.every(
    (t) =>
      t &&
      typeof t === 'object' &&
      typeof (t as { id?: unknown }).id === 'string' &&
      amountOk((t as { amount?: unknown }).amount, (t as { type?: unknown }).type) &&
      creditBillTargetOk(t as { type?: unknown; accountIdTo?: unknown }) &&
      refsOk(t as { type?: unknown; accountIdFrom?: unknown; accountIdTo?: unknown; payee?: unknown }),
  )
  if (!templateOk) {
    return { ok: false, error: 'One or more templates is malformed.' }
  }

  // Investments must be well-formed fixed deposits whose funding account is a
  // real bank account (and whose optional broker account is a real account).
  const investmentOk = investmentsRaw.every(
    (inv) => {
      if (!inv || typeof inv !== 'object') return false
      const i = inv as Record<string, unknown>
      if (i.type !== 'fixed_deposit') return false
      if (typeof i.id !== 'string' || typeof i.name !== 'string') return false
      if (
        typeof i.principal !== 'number' ||
        !Number.isFinite(i.principal) ||
        i.principal <= 0
      ) {
        return false
      }
      if (typeof i.fundingAccountId !== 'string') return false
      if (accountTypeById.get(i.fundingAccountId) !== 'savings') return false
      if (
        i.brokerAccountId !== null &&
        (typeof i.brokerAccountId !== 'string' ||
          !accountIds.has(i.brokerAccountId))
      ) {
        return false
      }
      return (
        i.interestPayout === 'monthly' || i.interestPayout === 'on_maturity'
      )
    },
  )
  if (!investmentOk) {
    return { ok: false, error: 'One or more investments is malformed.' }
  }

  return {
    ok: true,
    store: {
      accounts: accounts as Store['accounts'],
      actions: actions as Store['actions'],
      templates: templates as Store['templates'],
      investments: investmentsRaw as Store['investments'],
    },
  }
}
