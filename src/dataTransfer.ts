// Export / import helpers for the whole store, plus CSV export for cash flow.
// Pure functions — the UI handles file download/upload.

import type { Store } from './types'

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

const csvEscape = (value: string): string =>
  /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value

// One row per action. Account ids are resolved to names where possible.
export const buildCsv = (store: Store): string => {
  const nameOf = (id: string | null): string => {
    if (!id) return ''
    const acct = store.accounts.find((a) => a.id === id)
    return acct ? acct.name : id
  }
  const header = 'date,type,amount,currency,from,to,source,notes,status'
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
  const accountOk = accounts.every(
    (a) => a && typeof a === 'object' && typeof (a as { id?: unknown }).id === 'string' && typeof (a as { name?: unknown }).name === 'string',
  )
  if (!accountOk) {
    return { ok: false, error: 'One or more accounts is malformed.' }
  }
  const actionOk = actions.every(
    (a) => a && typeof a === 'object' && typeof (a as { id?: unknown }).id === 'string' && typeof (a as { amount?: unknown }).amount === 'number',
  )
  if (!actionOk) {
    return { ok: false, error: 'One or more actions is malformed.' }
  }
  return {
    ok: true,
    store: {
      accounts: accounts as Store['accounts'],
      actions: actions as Store['actions'],
      templates: templates as Store['templates'],
    },
  }
}
