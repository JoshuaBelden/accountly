<script lang="ts">
  import PaymentRow from "$lib/components/planner/PaymentRow.svelte"
  import { formatCurrency } from "$lib/utils/currency"
  import type { PlannedPaymentItem } from "$lib/utils/planner"

  export let items: PlannedPaymentItem[]
  export let plannerMonth: string

  $: paid = items.filter(item => item.status.isPaid).reduce((sum, item) => sum + item.status.amount, 0)
  $: remaining = items.filter(item => !item.status.isPaid).reduce((sum, item) => sum + item.status.amount, 0)
</script>

<div class="card">
  <div class="flex items-baseline justify-between mb-3">
    <h2 class="text-sm font-semibold text-gray-100">Bills & Loans</h2>
    <div class="flex gap-4 text-xs tabular-nums">
      <span class="text-gray-500">Paid <span class="text-gray-300">{formatCurrency(paid)}</span></span>
      <span class="text-gray-500">Remaining <span class="text-red-400">{formatCurrency(remaining)}</span></span>
    </div>
  </div>

  {#if items.length > 0}
    <div class="space-y-0.5">
      {#each items as item (`${item.kind}-${item.id}`)}
        <PaymentRow {item} {plannerMonth} />
      {/each}
    </div>
  {:else}
    <p class="text-xs text-gray-600">No bills or loan payments due this month.</p>
  {/if}
</div>
