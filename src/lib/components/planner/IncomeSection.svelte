<script lang="ts">
  import IncomeRow from "$lib/components/planner/IncomeRow.svelte"
  import { formatCurrency } from "$lib/utils/currency"
  import type { PlannedIncomeItem } from "$lib/utils/planner"

  export let items: PlannedIncomeItem[]

  $: expected = items.reduce((sum, item) => sum + item.amount, 0)
  $: received = items.filter(item => item.isReceived).reduce((sum, item) => sum + item.amount, 0)
  $: receivedCount = items.filter(item => item.isReceived).length
</script>

<div class="card">
  <div class="flex items-baseline justify-between mb-3">
    <h2 class="text-sm font-semibold text-gray-100">Income</h2>
    <div class="flex gap-4 text-xs tabular-nums">
      <span class="text-gray-500">
        Received <span class="text-emerald-400">{formatCurrency(received)}</span>
        <span class="text-gray-600">({receivedCount} of {items.length})</span>
      </span>
      <span class="text-gray-500">Expected <span class="text-gray-300">{formatCurrency(expected)}</span></span>
    </div>
  </div>

  {#if items.length > 0}
    <div class="space-y-0.5">
      {#each items as item (`${item.paycheck.id}-${item.date}`)}
        <IncomeRow {item} />
      {/each}
    </div>
  {:else}
    <p class="text-xs text-gray-600">No income scheduled this month.</p>
  {/if}
</div>
