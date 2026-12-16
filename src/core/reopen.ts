// Reopen support for add forms: whenever an undo hands the store-held reopen
// request to the form layer, the originating form consumes it (on mount — so
// it survives route changes — and whenever the tick bumps) and refills its
// fields with the submitted draft. Explicit opens stay fresh: they never
// consume a request.
import { useEffect } from 'react'
import type { ReopenRequest, StoreApi } from './types'

export const useReopen = (
  store: StoreApi,
  form: string,
  apply: (draft: ReopenRequest['draft']) => void,
): void => {
  const tick = store.reopenTick
  useEffect(() => {
    const req = store.takeReopen(form)
    if (req) apply(req.draft)
    // The effect runs on mount and on every reopen tick; the setters and
    // the store instance are stable, so neither needs to be a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick])
}