// Human-readable labels shared by the investment form and the per-kind
// holding cards. The form and the cards word the same properties
// differently; both wordings are kept here so each stays exactly as it was.
import type {
  InterestPayout,
  MaturityHandling,
} from './fixed-deposit/types'

// Investment-form wording.
export const INTEREST_PAYOUT_LABEL: Record<InterestPayout, string> = {
  monthly: 'Monthly',
  on_maturity: 'On maturity',
}

export const MATURITY_HANDLING_LABEL: Record<MaturityHandling, string> = {
  reinvest_all: 'Reinvest principal + interest',
  reinvest_principal: 'Reinvest principal alone',
  credit_to_savings: 'Credit to savings account',
}

// Holding-card wording.
export const INTEREST_PAYOUT_CARD_LABEL: Record<InterestPayout, string> = {
  monthly: 'Interest paid monthly',
  on_maturity: 'Interest on maturity',
}

export const MATURITY_HANDLING_CARD_LABEL: Record<MaturityHandling, string> = {
  reinvest_all: 'Renew principal + interest',
  reinvest_principal: 'Renew principal alone',
  credit_to_savings: 'Credit to savings',
}