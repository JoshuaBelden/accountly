/**
 * Represents one month's occurrence of a bill or loan payment, keyed by the month the payment is due
 * and optionally linked to the transaction that paid it. Exactly one of billId/loanAccountId is set.
 */
export interface PlannedPaymentAssignment {
  id: string
  plannerMonth: string
  billId?: string
  loanAccountId?: string
  transactionId?: string
  manuallyPaid?: boolean
}

/** Identifies which source (a Bill or a LoanAccount) an assignment tracks. */
export interface PaymentSourceRef {
  billId?: string
  loanAccountId?: string
}
