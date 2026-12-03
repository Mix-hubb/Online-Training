<script setup lang="ts">
// Bank and USDT slip check. The learner is already in the course: confirm the money (order paid, ledger entries),
// close the course with a reason, or close it and ban the account.
import { computed, onMounted, ref, watch } from 'vue';
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import StatusPill from '@/components/common/StatusPill.vue';
import * as api from '@/api/admin/paymentReview';
import { errorMessage } from '@/api/client';
import { dateTime, methodLabel, payAmount } from '@/utils/format';

const status = ref<'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
const rows = ref<api.SlipRow[] | null>(null);
const approving = ref<api.SlipRow | null>(null);
const rejecting = ref<{ row: api.SlipRow; ban: boolean } | null>(null);
const reason = ref('');
const busy = ref(false);
const err = ref('');
const selId = ref<string | null>(null);
const cur = computed(() => rows.value?.find((r) => r.slipId === selId.value) ?? rows.value?.[0] ?? null);
const tabs = [
  { v: 'PENDING' as const, t: 'To check' },
  { v: 'APPROVED' as const, t: 'Confirmed' },
  { v: 'REJECTED' as const, t: 'Not accepted' },
];
const statusLabel: Record<string, string> = { PENDING: 'To check', APPROVED: 'Confirmed', REJECTED: 'Not accepted' };
async function load() {
  rows.value = await api.list(status.value);
}
onMounted(load);
watch(status, load);
async function run(fn: () => Promise<unknown>) {
  busy.value = true;
  err.value = '';
  try {
    await fn();
    approving.value = null;
    rejecting.value = null;
    reason.value = '';
    await load();
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="admin-page d-flex flex-column ga-6">
    <AdminPageHeader title="Payment slips" subtitle="Check each bank slip against the bank statement, and each USDT transfer in the wallet or a block explorer. Learners are in the course from the moment they upload a slip. Confirm the payment when the money is there: the sale and the revenue shares are recorded then." />
    <div class="chipbar" role="group" aria-label="Status">
      <button v-for="o in tabs" :key="o.v" type="button" :aria-pressed="status === o.v" @click="status = o.v">{{ o.t }}</button>
    </div>
    <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
    <v-skeleton-loader v-if="!rows" type="card" color="surface" />
    <div v-else-if="!rows.length" class="panel pa-10 text-center text-body-2 text-muted">No slips here.</div>
    <div v-else class="cols">
      <ul class="slist panel">
        <li v-for="s in rows" :key="s.slipId">
          <button type="button" class="srow" :class="{ on: cur?.slipId === s.slipId }" :aria-current="cur?.slipId === s.slipId ? 'true' : undefined" @click="selId = s.slipId">
            <span class="d-flex justify-space-between ga-2 font-weight-bold text-body-2"><span>{{ s.order.user.name }}</span><span>{{ payAmount(s.order) }}</span></span>
            <span class="text-body-2 text-muted">{{ s.order.id.slice(-8).toUpperCase() }} · {{ methodLabel[s.order.method ?? 'bank'] ?? 'Bank transfer' }} · {{ dateTime(s.createdAt) }}</span>
            <StatusPill class="align-self-start" :label="statusLabel[s.status]" :tone="s.status === 'APPROVED' ? 'success' : s.status === 'REJECTED' ? 'danger' : 'warning'" />
          </button>
        </li>
      </ul>
      <section v-if="cur" class="panel detail" aria-label="Slip detail">
        <a :href="cur.url" target="_blank" rel="noopener" class="slip"><img :src="cur.url" alt="Transfer slip" /></a>
        <div class="dright">
          <h2 class="h2">{{ cur.order.user.name }}</h2>
          <dl class="dl">
            <dt>Email</dt>
            <dd>{{ cur.order.user.email }}</dd>
            <dt>Order</dt>
            <dd class="mono">{{ cur.order.id.slice(-8).toUpperCase() }}</dd>
            <dt>Course</dt>
            <dd>{{ cur.order.course.title }}</dd>
            <dt>Expected amount</dt>
            <dd class="font-weight-bold">{{ payAmount(cur.order) }}</dd>
            <template v-if="cur.order.method === 'usdt'">
              <dt>Network</dt>
              <dd>{{ cur.order.payNetwork }}</dd>
              <dt>Sent to</dt>
              <dd class="mono addr">{{ cur.order.payAddress }}</dd>
              <dt>Transaction hash</dt>
              <dd class="mono addr">{{ cur.txHash || 'Not given' }}</dd>
            </template>
            <dt>Uploaded</dt>
            <dd>{{ dateTime(cur.createdAt) }}</dd>
          </dl>
          <div v-if="cur.alreadyPaid && cur.status === 'PENDING'" class="callout warning" role="status">This learner already paid for this course with another order. Confirming records a second payment that you need to return. Not accepting this slip leaves the course open.</div>
          <div v-if="cur.reason" class="callout danger">Reason: {{ cur.reason }}</div>
          <template v-if="cur.status === 'PENDING'">
            <div>
              <label for="rj" class="d-block text-body-2 text-muted mb-1">Reason (needed to close the course or ban; the learner sees it)</label>
              <input id="rj" v-model="reason" type="text" class="ot-input" placeholder="e.g. amount does not match" maxlength="500" />
            </div>
            <div class="d-flex flex-wrap ga-2 mt-auto">
              <v-btn color="primary" min-height="46" @click="approving = cur">Confirm payment</v-btn>
              <v-btn variant="outlined" color="error" min-height="46" :disabled="!reason.trim()" @click="rejecting = { row: cur, ban: false }">{{ cur.alreadyPaid ? 'Do not accept' : 'Close the course' }}</v-btn>
              <v-btn variant="text" color="error" min-height="46" :disabled="!reason.trim()" @click="rejecting = { row: cur, ban: true }">Ban the account</v-btn>
            </div>
          </template>
        </div>
      </section>
    </div>
    <ConfirmDialog :model-value="!!approving" title="Did the money arrive?" confirm-label="Confirm payment" :loading="busy" @update:model-value="approving = null" @confirm="run(() => api.approve(approving!.order.id))">
      The order is marked as paid, the revenue shares are recorded and the learner gets a receipt. This cannot be undone.
    </ConfirmDialog>
    <ConfirmDialog
      :model-value="!!rejecting"
      :title="rejecting?.ban ? 'Ban this account?' : rejecting?.row.alreadyPaid ? 'Do not accept this slip?' : 'Close the course for this learner?'"
      :confirm-label="rejecting?.ban ? 'Ban the account' : rejecting?.row.alreadyPaid ? 'Do not accept' : 'Close the course'"
      danger
      :loading="busy"
      @update:model-value="rejecting = null"
      @confirm="run(() => api.reject(rejecting!.row.order.id, reason.trim(), rejecting!.ban))"
    >
      <template v-if="rejecting?.ban">{{ rejecting.row.order.user.name }} can no longer log in, and this slip is not accepted. You can unban the account on the Users page.</template>
      <template v-else-if="rejecting?.row.alreadyPaid">The learner is told why. The course stays open because another order is paid.</template>
      <template v-else>The learner is told why and can send a new slip, which opens the course again. Progress is kept.</template>
    </ConfirmDialog>
  </div>
</template>

<style scoped>
.addr {
  word-break: break-all;
}
.cols {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  align-items: flex-start;
}
.slist {
  flex: 1 1 320px;
  max-width: 400px;
  list-style: none;
  margin: 0;
  padding: 0;
  overflow: hidden;
}
.srow {
  width: 100%;
  text-align: left;
  cursor: pointer;
  padding: 16px 16px 16px 13px;
  border: 0;
  border-bottom: 1px solid var(--ot-border);
  border-left: 3px solid transparent;
  background: transparent;
  color: var(--ot-text);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.srow.on {
  border-left-color: var(--ot-accent);
  background: var(--ot-info-bg);
}
.srow:focus-visible {
  outline: 2px solid var(--ot-accent);
  outline-offset: -2px;
}
.detail {
  flex: 2 1 460px;
  min-width: 0;
  padding: 24px;
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
}
.slip {
  flex: 1 1 240px;
  min-height: 360px;
  border-radius: var(--ot-radius-control);
  border: 1px solid var(--ot-input-border);
  background: var(--ot-deep);
  overflow: hidden;
  display: block;
}
.slip img {
  width: 100%;
  height: 100%;
  max-height: 520px;
  object-fit: contain;
  display: block;
}
.dright {
  flex: 1 1 260px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}
.dl {
  margin: 0;
  display: grid;
  grid-template-columns: 120px 1fr;
  gap: 8px 12px;
  font-size: 14px;
}
.dl dt {
  color: var(--ot-muted);
}
.dl dd {
  margin: 0;
  word-break: break-word;
}
@media (max-width: 760px) {
  .slist {
    max-width: none;
  }
}
</style>
