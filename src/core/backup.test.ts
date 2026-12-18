// Tests for the JSON backup export (issue #42): the backup document shape,
// the dated filename and the download itself.
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  buildBackupJSON,
  backupFileName,
  downloadBackup,
  storeToBackupData,
  BACKUP_VERSION,
} from './backup'
import { createEmptyStore } from './storage'
import type { Store } from './types'

const seeded = (): Store => ({
  ...createEmptyStore(),
  accounts: [
    {
      id: 'acc-1',
      name: 'HDFC Savings',
      bank: 'HDFC',
      accountType: 'savings',
      currency: 'INR',
      openingBalance: 1000,
    },
  ],
})

describe('buildBackupJSON', () => {
  it('produces valid JSON carrying version, export time and the store', () => {
    const json = buildBackupJSON(seeded())
    const parsed = JSON.parse(json)
    expect(parsed.version).toBe(BACKUP_VERSION)
    expect(typeof parsed.exportedAt).toBe('string')
    expect(new Date(parsed.exportedAt).toISOString()).toBe(parsed.exportedAt)
    expect(parsed.store.accounts).toHaveLength(1)
    expect(parsed.store.accounts[0].name).toBe('HDFC Savings')
  })

  it('includes every store section so nothing is left out of the backup', () => {
    const parsed = JSON.parse(buildBackupJSON(seeded()))
    expect(Object.keys(parsed.store).sort()).toEqual(
      ['accounts', 'actions', 'debts', 'diary', 'investments', 'tax', 'templates', 'tools'].sort(),
    )
  })
})

describe('backupFileName', () => {
  it('is dated with the local export day', () => {
    // Built from local components so the expectation holds in any TZ.
    expect(backupFileName(new Date(2026, 0, 15, 22, 30))).toBe(
      'money-history-2026-01-15.json',
    )
  })
})

describe('storeToBackupData', () => {
  it('copies every store section out of the public store API', () => {
    const data = storeToBackupData({
      ...createEmptyStore(),
      accounts: [],
      actions: [],
      investments: [],
      debts: [],
      templates: [],
      netWorth: 0,
      error: null,
      refresh: () => {},
      reset: () => {},
    } as never)
    expect(Object.keys(data).sort()).toEqual(
      ['accounts', 'actions', 'debts', 'diary', 'investments', 'tax', 'templates', 'tools'].sort(),
    )
  })
})

describe('downloadBackup', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const stubDownload = () => {
    const createObjectURL = vi.fn(() => 'blob:mock-url')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click')
    return { createObjectURL, revokeObjectURL, click }
  }

  it('creates a blob URL, clicks a download anchor and releases the URL', () => {
    const { createObjectURL, revokeObjectURL, click } = stubDownload()

    downloadBackup(seeded())

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url')
  })

  it('hands the blob to the browser as application/json', () => {
    stubDownload()
    const captured: { blob?: Blob } = {}
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn((blob: Blob) => {
        captured.blob = blob
        return 'blob:mock-url'
      }),
      revokeObjectURL: vi.fn(),
    })

    downloadBackup(seeded())

    expect(captured.blob).toBeInstanceOf(Blob)
    expect(captured.blob?.type).toBe('application/json')
  })

  it('names the downloaded file with a dated .json name', async () => {
    const { click } = stubDownload()
    const captured: { anchor?: HTMLAnchorElement } = {}
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = realCreate(tag)
      if (tag === 'a') captured.anchor = el as HTMLAnchorElement
      return el
    })

    downloadBackup(seeded())

    expect(click).toHaveBeenCalled()
    expect(captured.anchor?.download).toMatch(
      /^money-history-\d{4}-\d{2}-\d{2}\.json$/,
    )
  })
})