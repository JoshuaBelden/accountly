import { loadFromStorage, saveToStorage } from "$lib/persistence/localStorage"
import type { PaymentSourceRef, PlannedPaymentAssignment } from "$lib/types"
import { writable } from "svelte/store"

const KEY = "plannerAssignments"

function matchesSource(assignment: PlannedPaymentAssignment, source: PaymentSourceRef): boolean {
  if (source.billId) return assignment.billId === source.billId
  if (source.loanAccountId) return assignment.loanAccountId === source.loanAccountId
  return false
}

function isOccurrence(assignment: PlannedPaymentAssignment, source: PaymentSourceRef, plannerMonth: string): boolean {
  return matchesSource(assignment, source) && assignment.plannerMonth === plannerMonth
}

function createPlannerStore() {
  const store = writable<PlannedPaymentAssignment[]>(loadFromStorage<PlannedPaymentAssignment[]>(KEY, []))
  store.subscribe(v => saveToStorage(KEY, v))

  return {
    subscribe: store.subscribe,
    set: store.set,

    /** Links a transaction as the payment for a bill/loan's occurrence in a month, moving it off any other occurrence. */
    linkPayment(source: PaymentSourceRef, plannerMonth: string, transactionId: string) {
      store.update(list => {
        const unlinked = list.map(a => (a.transactionId === transactionId ? { ...a, transactionId: undefined } : a))
        if (unlinked.some(a => isOccurrence(a, source, plannerMonth))) {
          return unlinked.map(a => (isOccurrence(a, source, plannerMonth) ? { ...a, transactionId } : a))
        }
        return [...unlinked, { id: crypto.randomUUID(), plannerMonth, ...source, transactionId }]
      })
    },
    clearTransactionLink(transactionId: string) {
      store.update(list => list.map(a => (a.transactionId === transactionId ? { ...a, transactionId: undefined } : a)))
    },
    /** Marks or unmarks a bill/loan payment as manually paid for a given month. Creates a record if none exists. */
    setManuallyPaid(source: PaymentSourceRef, plannerMonth: string, paid: boolean) {
      store.update(list => {
        if (list.some(a => isOccurrence(a, source, plannerMonth))) {
          return list.map(a => (isOccurrence(a, source, plannerMonth) ? { ...a, manuallyPaid: paid } : a))
        }
        return [...list, { id: crypto.randomUUID(), plannerMonth, ...source, manuallyPaid: paid }]
      })
    },
  }
}

export const plannerStore = createPlannerStore()
