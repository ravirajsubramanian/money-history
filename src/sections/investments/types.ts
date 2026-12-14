// Investments section: assets tracked independently of bank accounts.
import type {
  FixedDepositInvestment,
  InterestPayout,
  MaturityHandling,
} from './fixed-deposit/types'
import type { RecurringDepositInvestment } from './recurring-deposit/types'
import type { BondInvestment } from './bonds/types'
import type { SecurityInvestment } from './securities/types'
import type { GoldInvestment } from './gold/types'
import type { LockInInvestment } from './lock-in/types'
import type { RetirementInvestment } from './retirement/types'
import type { RealEstateInvestment } from './real-estate/types'
import type { ForeignHoldingInvestment } from './foreign/types'
import type { FixedDepositApi } from './fixed-deposit/types'
import type { RecurringDepositApi } from './recurring-deposit/types'
import type { BondsApi } from './bonds/types'
import type { SecuritiesApi } from './securities/types'
import type { GoldApi } from './gold/types'
import type { LockInApi } from './lock-in/types'
import type { RetirementApi } from './retirement/types'
import type { RealEstateApi } from './real-estate/types'
import type { ForeignApi } from './foreign/types'

export type InvestmentType =
  | 'fixed_deposit'
  | 'recurring_deposit'
  | 'bond'
  | 'stock'
  | 'mutual_fund'
  | 'gold'
  | 'ppf'
  | 'ssy'
  | 'epf'
  | 'nps'
  | 'real_estate'
  | 'rsu'
  | 'foreign_investment'

export type Investment =
  | FixedDepositInvestment
  | RecurringDepositInvestment
  | BondInvestment
  | SecurityInvestment
  | GoldInvestment
  | LockInInvestment
  | RetirementInvestment
  | RealEstateInvestment
  | ForeignHoldingInvestment

// Store methods the whole investments section exposes to the UI: generic
// CRUD plus one API surface per investment kind.
export interface InvestmentsApi
  extends
    FixedDepositApi,
    RecurringDepositApi,
    BondsApi,
    SecuritiesApi,
    GoldApi,
    LockInApi,
    RetirementApi,
    RealEstateApi,
    ForeignApi {
  investments: Investment[]
  removeInvestment: (id: string) => void
  // Shared rename for the kinds whose card edit is name-only.
  renameInvestment: (id: string, name: string) => void
}

// The string-state bag the add-investment form drives its per-kind field
// modules with. Values are kept as raw strings (as entered) and parsed at
// save time; per-kind readiness and payload building live with each kind.
export interface InvestmentFormValues {
  name: string
  principal: string
  monthlyAmount: string
  termMonths: string
  fundingAccountId: string
  brokerAccountId: string
  interestRatePct: string
  startDate: string
  maturityDate: string
  interestPayout: InterestPayout
  maturityHandling: MaturityHandling
  currency: string
  value: string
}