// Shared fields for the "Pay external payee" action type, used by the record
// form, the edit modal and the recurring-template form so all three stay in
// sync (and all three get payee autocomplete).
//
// Payees are free text on the transaction — they are deliberately NOT tracked
// as entities, so there is nothing to keep in sync beyond the name.
import type { Account } from '../accounts/types'

interface Props {
  // Prefix for the field ids, so several of these can coexist in one document.
  idPrefix: string
  accounts: Account[]
  accountIdFrom: string
  payee: string
  // Payee names seen on past payments, offered as autocomplete suggestions.
  suggestions: string[]
  onChange: (patch: { accountIdFrom?: string; payee?: string }) => void
  // Set when the hint about credit-card payments should be shown.
  showCardHint?: boolean
}

export const PayeeFields = ({
  idPrefix,
  accounts,
  accountIdFrom,
  payee,
  suggestions,
  onChange,
  showCardHint = false,
}: Props) => (
  <>
    <div className="field">
      <label htmlFor={`${idPrefix}-pay-from`}>Paid from</label>
      <select
        id={`${idPrefix}-pay-from`}
        value={accountIdFrom}
        onChange={(e) => onChange({ accountIdFrom: e.target.value })}
      >
        <option value="">Select…</option>
        {/* A payment can be paid from a bank account or a credit card. */}
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      {showCardHint && (
        <p className="muted small">
          Paying from a credit card adds to that card&apos;s debt. Use a
          transfer to pay a card bill off.
        </p>
      )}
    </div>
    <div className="field">
      <label htmlFor={`${idPrefix}-payee`}>Payee *</label>
      <input
        id={`${idPrefix}-payee`}
        value={payee}
        onChange={(e) => onChange({ payee: e.target.value })}
        placeholder="e.g. Landlord, Society association, Wife"
        list={`${idPrefix}-payee-suggestions`}
      />
      <datalist id={`${idPrefix}-payee-suggestions`}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <p className="muted small">
        Payees are not tracked as accounts — only the name recorded on this
        transaction.
      </p>
    </div>
  </>
)