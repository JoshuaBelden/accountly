import type { Paycheck } from "$lib/types"

export function todayISO(): string {
  const now = new Date()
  return isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

export function monthKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  return `${y}-${m}`
}

export function currentMonth(): string {
  return monthKey(new Date())
}

export function formatMonth(month: string): string {
  const [year, m] = month.split("-").map(Number)
  const date = new Date(year, m - 1, 1)
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" })
}

export function addMonths(month: string, n: number): string {
  const [year, m] = month.split("-").map(Number)
  const date = new Date(year, m - 1 + n, 1)
  return monthKey(date)
}

export function daysInMonth(month: string): number {
  const [year, m] = month.split("-").map(Number)
  return new Date(year, m, 0).getDate()
}

export function clampDay(day: number, month: string): number {
  return Math.min(day, daysInMonth(month))
}

export function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

const MS_PER_DAY = 86400000

/**
 * Lists the dates (YYYY-MM-DD) in a month that fall a whole number of intervals from an anchor date.
 * Counts calendar days in UTC so neither the local UTC offset nor a daylight saving change can move a date.
 */
function recurringDaysInMonth(anchorDate: string, intervalDays: number, month: string): string[] {
  const [anchorYear, anchorMonth, anchorDay] = anchorDate.split("-").map(Number)
  const [year, m] = month.split("-").map(Number)
  const anchorDayNumber = Date.UTC(anchorYear, anchorMonth - 1, anchorDay) / MS_PER_DAY
  const monthStartDayNumber = Date.UTC(year, m - 1, 1) / MS_PER_DAY
  const monthEndDayNumber = monthStartDayNumber + daysInMonth(month) - 1

  const daysSinceLastOccurrence =
    (((monthStartDayNumber - anchorDayNumber) % intervalDays) + intervalDays) % intervalDays
  const days: string[] = []
  for (
    let dayNumber = monthStartDayNumber + ((intervalDays - daysSinceLastOccurrence) % intervalDays);
    dayNumber <= monthEndDayNumber;
    dayNumber += intervalDays
  ) {
    days.push(new Date(dayNumber * MS_PER_DAY).toISOString().split("T")[0])
  }
  return days
}

/**
 * Returns an array of ISO date strings (YYYY-MM-DD) for pay days
 * in the given month for the given paycheck configuration.
 */
export function getPayDaysInMonth(paycheck: Paycheck, month: string): string[] {
  const [year, m] = month.split("-").map(Number)
  const days: string[] = []

  switch (paycheck.frequency) {
    case "monthly": {
      const day = paycheck.monthlyDay ?? 1
      days.push(isoDate(year, m, clampDay(day, month)))
      break
    }

    case "semimonthly": {
      const sd = paycheck.semimonthlyDays ?? { firstDay: 1, secondDay: 15 }
      days.push(isoDate(year, m, clampDay(sd.firstDay, month)))
      days.push(isoDate(year, m, clampDay(sd.secondDay, month)))
      break
    }

    case "biweekly": {
      if (!paycheck.biweeklyAnchorDate) break
      days.push(...recurringDaysInMonth(paycheck.biweeklyAnchorDate, 14, month))
      break
    }

    case "weekly": {
      if (!paycheck.weeklyAnchorDate) break
      days.push(...recurringDaysInMonth(paycheck.weeklyAnchorDate, 7, month))
      break
    }
  }

  return days.sort()
}

/**
 * Finds the scheduled pay date closest to a given transaction date, within a tolerance window.
 * Checks the transaction's month and adjacent months to handle boundary cases.
 * @returns The matching pay date string (YYYY-MM-DD), or undefined if none within tolerance.
 */
export function findMatchingPayDate(paycheck: Paycheck, txDate: string, toleranceDays = 4): string | undefined {
  const txTime = new Date(txDate + "T00:00:00").getTime()
  const toleranceMs = toleranceDays * 86400000
  const txMonth = txDate.substring(0, 7)

  const candidates = [
    ...getPayDaysInMonth(paycheck, addMonths(txMonth, -1)),
    ...getPayDaysInMonth(paycheck, txMonth),
    ...getPayDaysInMonth(paycheck, addMonths(txMonth, 1)),
  ]

  for (const payDate of candidates) {
    const payTime = new Date(payDate + "T00:00:00").getTime()
    if (Math.abs(txTime - payTime) <= toleranceMs) return payDate
  }

  return undefined
}

/**
 * Finds the month (YYYY-MM) whose occurrence of a monthly due day is closest to a payment date, so a
 * bill paid a few days early or late counts toward the occurrence it was meant for. Falls back to the
 * payment's own month when no due date is within tolerance or the due day is unknown.
 */
export function findMatchingDueMonth(dueDay: number | undefined, paymentDate: string, toleranceDays = 10): string {
  const paymentMonth = paymentDate.substring(0, 7)
  if (dueDay == null) return paymentMonth

  const paymentTime = new Date(paymentDate + "T00:00:00").getTime()
  const toleranceMs = toleranceDays * 86400000

  const closest = [-1, 0, 1]
    .map(offset => addMonths(paymentMonth, offset))
    .map(month => {
      const [year, monthNum] = month.split("-").map(Number)
      const dueTime = new Date(isoDate(year, monthNum, clampDay(dueDay, month)) + "T00:00:00").getTime()
      return { month, distance: Math.abs(paymentTime - dueTime) }
    })
    .sort((a, b) => a.distance - b.distance)[0]

  return closest.distance <= toleranceMs ? closest.month : paymentMonth
}

export function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number)
  const d = new Date(year, month - 1, day)
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

export function formatDateShort(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number)
  const d = new Date(year, month - 1, day)
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}
