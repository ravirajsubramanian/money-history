// Integration test for the dashboard backup widget (issue #42): the History
// snapshot feature is gone and the Export JSON button backs the whole store
// up as a downloadable file.
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, act, screen } from '@testing-library/react'
import { useStore } from '../../core/useStore'
import { HomePage } from './HomePage'
import type { StoreApi } from '../../core/useStore'

const mount = () => {
  let store!: StoreApi
  const Inner = () => {
    const s = useStore()
    store = s
    return <HomePage store={s} />
  }
  render(<Inner />)
  return store
}

describe('dashboard backup widget', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('no longer offers manual snapshot recording', () => {
    mount()
    expect(screen.queryByText('Record snapshot')).toBeNull()
    expect(screen.queryByLabelText('History')).toBeNull()
  })

  it('exports the entered data as JSON when Export JSON is clicked', () => {
    const captured: { blob?: Blob } = {}
    const createObjectURL = vi.fn((blob: Blob) => {
      captured.blob = blob
      return 'blob:mock-url'
    })
    vi.stubGlobal('URL', {
      createObjectURL,
      revokeObjectURL: vi.fn(),
    })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click')

    const store = mount()
    act(() => {
      store.addAccount({
        name: 'HDFC Savings',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance: 1000,
      })
    })

    act(() => {
      screen.getByRole('button', { name: 'Export data as JSON' }).click()
    })

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)

    const blob = captured.blob
    expect(blob).toBeInstanceOf(Blob)
    expect(blob?.type).toBe('application/json')
    // jsdom's Blob has no .text(); read it through FileReader.
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsText(blob as Blob)
    }).then((text) => {
      const parsed = JSON.parse(text)
      expect(parsed.store.accounts[0].name).toBe('HDFC Savings')
    })
  })
})