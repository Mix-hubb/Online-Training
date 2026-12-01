<script setup lang="ts">
// Payouts list (admin, instructor earnings, partner payouts). Each row links to the wire transfer slip when there is one;
// with canAttach (admin) a row can attach or replace it.
import type { Payout } from '@/types';
import { SLIP_ACCEPT } from '@/api/admin/revenue';
import { date, money } from '@/utils/format';
defineProps<{ payouts: Payout[]; showPartner?: boolean; canAttach?: boolean; attaching?: string | null }>();
const emit = defineEmits<{ attach: [payout: Payout, file: File] }>();
function picked(p: Payout, e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (f) emit('attach', p, f);
}
</script>

<template>
  <div v-if="!payouts.length" class="panel pa-8 text-center text-body-2 text-muted">No payouts yet.</div>
  <div v-else class="table-scroll">
    <table class="data-table" style="min-width: 860px">
      <caption class="sr-only">Payouts</caption>
      <thead>
        <tr>
          <th scope="col">Paid on</th>
          <th v-if="showPartner" scope="col">Partner</th>
          <th scope="col">Period</th>
          <th scope="col">Reference</th>
          <th scope="col">Entries</th>
          <th scope="col">Transfer slip</th>
          <th scope="col" class="text-right">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in payouts" :key="p.id">
          <td class="text-no-wrap">{{ date(p.paidAt) }}</td>
          <td v-if="showPartner" class="font-weight-medium">{{ p.partner?.name }}</td>
          <td class="text-no-wrap text-2">{{ p.periodFrom ? date(p.periodFrom) : '…' }} – {{ p.periodTo ? date(p.periodTo) : date(p.paidAt) }}</td>
          <td>{{ p.reference ?? '—' }}<div v-if="p.note" class="text-caption text-muted">{{ p.note }}</div></td>
          <td>{{ p._count?.entries ?? '—' }}</td>
          <td class="text-no-wrap">
            <a v-if="p.slipUrl" :href="p.slipUrl" target="_blank" rel="noopener" class="row-link">View slip</a>
            <span v-else-if="!canAttach" class="text-muted">—</span>
            <label v-if="canAttach" class="row-link attach" :class="{ busy: attaching === p.id }">
              {{ attaching === p.id ? 'Uploading…' : p.slipUrl ? 'Replace' : 'Attach slip' }}
              <input type="file" class="sr-only" :accept="SLIP_ACCEPT" :disabled="attaching === p.id" @change="picked(p, $event)" />
            </label>
          </td>
          <td class="text-right text-no-wrap font-weight-bold">{{ money(p.totalMinor, p.currency) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.attach {
  cursor: pointer;
  margin-left: 8px;
}
.attach:focus-within {
  outline: 2px solid var(--ot-accent);
  outline-offset: 2px;
}
.attach.busy {
  cursor: progress;
  opacity: 0.6;
}
</style>
