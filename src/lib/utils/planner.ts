import type {
  Bill,
  BudgetCategory,
  LoanAccount,
  MonthlyBudgetOverride,
  PaymentSourceRef,
  Paycheck,
  PlannedPaymentAssignment,
  Transaction,
} from "$lib/types"
import { findMatchingDueMonth, getPayDaysInMonth } from "$lib/utils/date"

export function effectiveBudgetAmount(
  overrides: MonthlyBudgetOverride[],
  categoryId: string,
  subcategoryId: string | undefined,
  defaultAmount: number,
  month: string,
): number {
  const override = overrides.find(o => o.categoryId === categoryId && o.subcategoryId === subcategoryId && o.month === month)
  return override?.budgetAmount ?? defaultAmount
}

export interface ResolvedPaymentStatus {
  transaction: Transaction | null
  clearedByImport: boolean
  manuallyPaid: boolean
  isPaid: boolean
  amount: number
}

/**
 * Single source of truth for "is this bill/loan payment paid" — trusts the assignment's linked
 * transaction first, and falls back to scanning cleared transactions whose nearest due date falls in
 * the planner month when no assignment (or no linked transaction) exists yet.
 */
export function resolvePaymentStatus(
  sourceId: string,
  matchField: "billId" | "loanAccountId",
  defaultAmount: number,
  dueDayOfMonth: number | undefined,
  assignment: PlannedPaymentAssignment | null,
  transactions: Transaction[],
  plannerMonth: string,
): ResolvedPaymentStatus {
  const transaction =
    (assignment?.transactionId
      ? transactions.find(t => t.id === assignment.transactionId)
      : transactions.find(
          t =>
            t[matchField] === sourceId &&
            t.clearedStatus === "cleared" &&
            findMatchingDueMonth(dueDayOfMonth, t.date) === plannerMonth,
        )) ?? null
  const clearedByImport = transaction?.clearedStatus === "cleared"
  const manuallyPaid = !clearedByImport && assignment?.manuallyPaid === true
  const isPaid = clearedByImport || manuallyPaid
  const amount = clearedByImport && transaction ? transaction.amount : defaultAmount
  return { transaction, clearedByImport, manuallyPaid, isPaid, amount }
}

/** One scheduled income deposit within a planner month, with whether a matching cleared deposit has arrived. */
export interface PlannedIncomeItem {
  paycheck: Paycheck
  date: string
  amount: number
  isReceived: boolean
}

/** Lists every scheduled income deposit in a month in date order, using the actual amount once received. */
export function buildIncomeItems(
  paychecks: Paycheck[],
  transactions: Transaction[],
  month: string,
): PlannedIncomeItem[] {
  return paychecks
    .flatMap(paycheck => getPayDaysInMonth(paycheck, month).map(date => ({ paycheck, date })))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ paycheck, date }) => {
      const deposit = transactions.find(
        t =>
          t.paycheckId === paycheck.id &&
          t.plannedPaycheckDate === date &&
          t.type === "income" &&
          t.clearedStatus === "cleared",
      )
      return { paycheck, date, amount: deposit ? deposit.amount : paycheck.expectedAmount, isReceived: !!deposit }
    })
}

/** One bill or loan payment due within a planner month, with its resolved paid status. */
export interface PlannedPaymentItem {
  id: string
  name: string
  kind: "bill" | "loan"
  dueDayOfMonth?: number
  autoPay: boolean
  source: PaymentSourceRef
  status: ResolvedPaymentStatus
}

/** Lists every monthly bill and loan payment due in a month, sorted by due day with undated items last. */
export function buildPaymentItems(
  bills: Bill[],
  loans: LoanAccount[],
  assignments: PlannedPaymentAssignment[],
  transactions: Transaction[],
  month: string,
): PlannedPaymentItem[] {
  const monthAssignments = assignments.filter(a => a.plannerMonth === month)

  const billItems = bills
    .filter(bill => bill.frequency === "monthly")
    .map((bill): PlannedPaymentItem => {
      const assignment = monthAssignments.find(a => a.billId === bill.id) ?? null
      return {
        id: bill.id,
        name: bill.name,
        kind: "bill",
        dueDayOfMonth: bill.dueDayOfMonth,
        autoPay: bill.autoPay,
        source: { billId: bill.id },
        status: resolvePaymentStatus(
          bill.id,
          "billId",
          bill.amount,
          bill.dueDayOfMonth,
          assignment,
          transactions,
          month,
        ),
      }
    })

  const loanItems = loans
    .filter(loan => loan.paymentFrequency === "monthly")
    .map((loan): PlannedPaymentItem => {
      const assignment = monthAssignments.find(a => a.loanAccountId === loan.id) ?? null
      return {
        id: loan.id,
        name: loan.name,
        kind: "loan",
        dueDayOfMonth: loan.paymentDueDay,
        autoPay: false,
        source: { loanAccountId: loan.id },
        status: resolvePaymentStatus(
          loan.id,
          "loanAccountId",
          loan.minimumPayment,
          loan.paymentDueDay,
          assignment,
          transactions,
          month,
        ),
      }
    })

  return [...billItems, ...loanItems].sort((a, b) => (a.dueDayOfMonth ?? 99) - (b.dueDayOfMonth ?? 99))
}

/**
 * Sums every category/subcategory's budgeted amount, applying a month-specific override in place of
 * the default when one exists. Bills and loans never carry a budget category, so budget spending and
 * committed bill/loan payments are naturally distinct — nothing here is excluded on their account.
 */
export function computeBudgetTotal(categories: BudgetCategory[], overrides: MonthlyBudgetOverride[], month: string): number {
  return categories.reduce((sum, category) => {
    if (category.subcategories.length === 0) {
      return sum + effectiveBudgetAmount(overrides, category.id, undefined, category.monthlyBudget, month)
    }
    return (
      sum +
      category.subcategories.reduce(
        (subSum, sub) => subSum + effectiveBudgetAmount(overrides, category.id, sub.id, sub.monthlyBudget, month),
        0,
      )
    )
  }, 0)
}

export interface CategorySpendingLine {
  categoryId: string
  subcategoryId: string
  label: string
  budgeted: number
  cleared: number
}

export interface CategorySpendingGroup {
  categoryId: string
  label: string
  budgeted: number
  cleared: number
  subcategories: CategorySpendingLine[]
}

/**
 * Sums cleared spend for a budget category/subcategory. Excludes income and any transaction already
 * tracked as a bill or loan payment, so committed bills/loans are never double-counted as budget
 * category spend even if the bill happens to carry the same category for organizational purposes.
 */
export function categorySpend(transactions: Transaction[], categoryId: string, subcategoryId?: string): number {
  return transactions
    .filter(t => t.type !== "income" && t.type !== "bill_payment" && t.type !== "loan_payment" && t.clearedStatus === "cleared")
    .reduce((sum, t) => {
      if (t.splits?.length) {
        const matching = t.splits.filter(s => s.categoryId === categoryId && (!subcategoryId || s.subcategoryId === subcategoryId))
        return sum + matching.reduce((subSum, split) => subSum + split.amount, 0)
      }
      const matches = subcategoryId ? t.categoryId === categoryId && t.subcategoryId === subcategoryId : t.categoryId === categoryId
      return matches ? sum + t.amount : sum
    }, 0)
}

/** Groups every budget category with its subcategories' budgeted amount and cleared spend for the month, for at-a-glance spending tracking. */
export function computeCategorySpendingGroups(
  categories: BudgetCategory[],
  transactions: Transaction[],
  overrides: MonthlyBudgetOverride[],
  month: string,
): CategorySpendingGroup[] {
  const sortedCategories = [...categories].sort((a, b) => a.sortOrder - b.sortOrder)

  return sortedCategories.map(category => {
    if (category.subcategories.length === 0) {
      return {
        categoryId: category.id,
        label: category.name,
        budgeted: effectiveBudgetAmount(overrides, category.id, undefined, category.monthlyBudget, month),
        cleared: categorySpend(transactions, category.id),
        subcategories: [],
      }
    }

    const subcategories: CategorySpendingLine[] = [...category.subcategories]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(sub => ({
        categoryId: category.id,
        subcategoryId: sub.id,
        label: sub.name,
        budgeted: effectiveBudgetAmount(overrides, category.id, sub.id, sub.monthlyBudget, month),
        cleared: categorySpend(transactions, category.id, sub.id),
      }))

    return {
      categoryId: category.id,
      label: category.name,
      budgeted: subcategories.reduce((sum, line) => sum + line.budgeted, 0),
      cleared: categorySpend(transactions, category.id),
      subcategories,
    }
  })
}
