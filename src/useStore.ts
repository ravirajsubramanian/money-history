import { useCallback, useEffect, useRef, useState } from 'react'
import { Store, StoreApi } from './types'
import {
  STORAGE_KEY,
  AddActionPayload,
  AddAccountPayload,
  addAction,
  addAccount,
  createEmptyStore,
  netWorth,
  removeAccount,
  removeAction,
  validateAddAction,
} from './storeLogic'

type StorageState = {
  store: Store
  error: string | null
}

const loadStore = (): Store => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createEmptyStore()
    const parsed = JSON.parse(raw) as Partial<Store>
    return {
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      actions: Array.isArray(parsed.actions) ? parsed.actions : [],
    }
  } catch {
    return createEmptyStore()
  }
}

export const useStore = (): StoreApi => {
  const [, setTick] = useState(0)
  const stateRef = useRef<StorageState>({ store: loadStore(), error: null })

  // Persist to localStorage whenever the store changes.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateRef.current.store))
    } catch {
      // localStorage unavailable (private mode, quota). Keep in-memory only.
    }
  })

  const flush = useCallback(() => {
    setTick((t) => t + 1)
  }, [])

  const addAccountAction = useCallback(
    (payload: AddAccountPayload) => {
      const account = addAccount(stateRef.current.store, payload)
      stateRef.current = {
        store: { ...stateRef.current.store, accounts: [...stateRef.current.store.accounts, account] },
        error: null,
      }
      flush()
      return account
    },
    [flush],
  )

  const removeAccountAction = useCallback(
    (id: string) => {
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          accounts: removeAccount(stateRef.current.store, id),
        },
        error: null,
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
        store: { ...stateRef.current.store, actions: [...stateRef.current.store.actions, action] },
        error: null,
      }
      flush()
      return action
    },
    [flush],
  )

  const removeActionAction = useCallback(
    (id: string) => {
      stateRef.current = {
        store: {
          ...stateRef.current.store,
          actions: removeAction(stateRef.current.store, id),
        },
        error: null,
      }
      flush()
    },
    [flush],
  )

  const resetStore = useCallback(() => {
    stateRef.current = { store: createEmptyStore(), error: null }
    flush()
  }, [flush])

  // NOTE: useMemo on the memoized accounts/actions would be stale across renders
  // because stateRef identity never changes. Recompute each render; flush()
  // forces a re-render when the store mutates.
  const accounts = stateRef.current.store.accounts
  const actions = stateRef.current.store.actions
  const nw = netWorth(accounts, actions)

  const objRef = useRef<StoreApi>(null!)
  if (!objRef.current) {
    objRef.current = {
      accounts,
      actions,
      netWorth: nw,
      error: stateRef.current.error,
      refresh: flush,
      addAccount: addAccountAction,
      removeAccount: removeAccountAction,
      addAction: addActionAction,
      removeAction: removeActionAction,
      reset: resetStore,
    }
  } else {
    const o = objRef.current
    o.accounts = accounts
    o.actions = actions
    o.netWorth = nw
    o.error = stateRef.current.error
  }
  return objRef.current
}

export type { StoreApi } from './types'
export type { Account, Action, Store } from './types'
