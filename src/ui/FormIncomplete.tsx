// Explains why the primary button is gated off. A disabled button alone
// makes a form look broken — the user fills what they think are the fields
// and the button still does nothing, with no clue what it waits for.
// Rendering the pending requirements above the actions turns the silence
// into a checklist. Callers pass an empty array when the form is complete.
interface Props {
  reasons: string[]
  // Shown when nothing is missing; defaults to a save-independent phrasing.
  emptyHint?: string
}

export const FormIncomplete = ({ reasons, emptyHint }: Props) => {
  if (reasons.length === 0) {
    return emptyHint ? (
      <p className="form-incomplete form-incomplete-ok">{emptyHint}</p>
    ) : null
  }
  return (
    <div className="form-incomplete" role="status">
      <span className="form-incomplete-title">Still needed:</span>
      <ul>
        {reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </div>
  )
}