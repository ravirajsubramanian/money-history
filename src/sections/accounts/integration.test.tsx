// Integration tests for the Accounts section: the add-account form's
// "Still needed" hint on its gated primary button.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../../core/useStore'
import { AccountsPage } from './AccountsPage'
import type { StoreApi } from '../../core/useStore'
import type { ReactNode } from 'react'

const mount = (Page: (s: StoreApi) => ReactNode) => {
  let store!: StoreApi
  const inner = (
    <Provider onReady={(s) => { store = s }} Page={Page} />
  )
  render(<MemoryRouter>{inner}</MemoryRouter>)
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

describe('add account form hints', () => {
  beforeEach(() => localStorage.clear())

  it('gates the Add account button with the missing name until it is filled', () => {
    mount((s) => <AccountsPage store={s} />)

    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    const addBtn = screen.getByRole('button', { name: 'Add account' })

    // Gated: the hint names exactly what is missing.
    expect(addBtn).toBeDisabled()
    expect(screen.getByText('Still needed:')).toBeInTheDocument()
    expect(
      screen.getByText('Account name is required.'),
    ).toBeInTheDocument()

    // Typing a name clears the hint and enables the button.
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Bank Account 2' },
    })
    expect(screen.queryByText('Still needed:')).not.toBeInTheDocument()
    expect(addBtn).toBeEnabled()
  })
})