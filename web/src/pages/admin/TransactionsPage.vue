<script setup lang="ts">
// Payment transactions (2026-12-09): every order, so an admin can see who bought which course, how and when.
// Filters: status, method, course, order date, buyer name / email / order number. Export CSV. Click a row for detail.
// Read only: slips are approved on the Payment slips page. A bank / USDT slip image shows here only after it is approved.
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import OtSelect from '@/components/common/OtSelect.vue';
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue';
import StatusPill from '@/components/common/StatusPill.vue';
import * as api from '@/api/admin/transactions';
import { get, errorMessage } from '@/api/client';
import type { AdminCourseRow } from '@/api/admin/courses';
import type { Paged } from '@/types';
import { dateTime, methodLabel, money, percentBp } from '@/utils/format';

const route = useRoute();
const router = useRouter();
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const q = ref({
  status: str(route.query.status),
  method: str(route.query.method),
  courseId: str(route.query.course),
  from: str(route.query.from),
  to: str(route.query.to),
  q: str(route.query.q),
  page: 1,
});
const data = ref<Awaited<ReturnType<typeof api.list>> | null>(null);
const courses = ref<AdminCourseRow[]>([]);
const err = ref('');
const exporting = ref(false);
const open = ref<api.TransactionDetail | null>(null);
const opening = ref('');

const statusLabel: Record<api.OrderStatus, string> = { PENDING: 'Not paid yet', AWAITING_SLIP: 'Bank / USDT, waiting for slip', PAID: 'Paid', FAILED: 'Failed / expired' };
const statusTone: Record<api.OrderStatus, 'success' | 'warning' | 'danger' | 'neutral'> = { PENDING: 'neutral', AWAITING_SLIP: 'warning', PAID: 'success', FAILED: 'danger' };
const slipLabel = { PENDING: 'Slip waiting', APPROVED: 'Slip approved', REJECTED: 'Slip rejected' } as const;
const method = (t: api.Transaction) => (t.method ? methodLabel[t.method] ?? t.method : t.provider === 'STRIPE' ? 'Card' : t.provider);
const filtered = computed(() => !!(q.value.status || q.value.method || q.value.courseId || q.value.from || q.value.to || q.value.q));

async function load() {
  err.value = '';
  try {
    data.value = await api.list(q.value);
  } catch (e) {
    err.value = errorMessage(e);
  }
}
onMounted(async () => {
  void load();
  courses.value = (await get<Paged<AdminCourseRow>>('/admin/courses', { pageSize: 100 })).items;
});
let t: ReturnType<typeof setTimeout> | undefined;
watch(
  () => ({ ...q.value }),
  (now, before) => {
    if (now.page === before.page && now.page !== 1) return void (q.value.page = 1);
    const { courseId, page: _page, ...rest } = now;
    const query = Object.fromEntries(Object.entries({ ...rest, course: courseId }).filter(([, v]) => v));
    void router.replace({ query, state: { keepScroll: true } });
    clearTimeout(t);
    t = setTimeout(load, now.q !== before.q ? 300 : 0);
  },
);
function reset() {
  q.value = { status: '', method: '', courseId: '', from: '', to: '', q: '', page: 1 };
}
async function exportCsv() {
  exporting.value = true;
  try {
    await api.csv(q.value);
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    exporting.value = false;
  }
}
async function show(r: api.Transaction) {
  opening.value = r.id;
  try {
    open.value = await api.detail(r.id);
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    opening.value = '';
  }
}
</script>

<template>
  <div class="admin-page d-flex flex-column ga-6">
    <AdminPageHeader title="Payment transactions" subtitle="Every order: who bought which course, how they paid and where it stands. Click a row for the details.">
      <v-btn variant="outlined" prepend-icon="mdi-download" :loading="exporting" @click="exportCsv">Export CSV</v-btn>
    </AdminPageHeader>

    <div class="filters">
      <div class="grow2">
        <label for="t-q" class="sr-only">Search</label>
        <input id="t-q" v-model="q.q" type="search" class="ot-input" placeholder="Buyer name, email or order number" />
      </div>
      <div class="grow2">
        <label for="t-c" class="sr-only">Course</label>
        <OtSelect id="t-c" v-model="q.courseId" :items="[{ value: '', title: 'All courses' }, ...courses.map((c) => ({ value: c.id, title: c.title }))]" />
      </div>
      <div class="grow1">
        <label for="t-s" class="sr-only">Status</label>
        <OtSelect id="t-s" v-model="q.status" :items="[{ value: '', title: 'Any status' }, ...Object.entries(statusLabel).map(([value, title]) => ({ value, title }))]" />
      </div>
      <div class="grow1">
        <label for="t-m" class="sr-only">Payment method</label>
        <OtSelect id="t-m" v-model="q.method" :items="[{ value: '', title: 'Any method' }, ...Object.entries(methodLabel).map(([value, title]) => ({ value, title }))]" />
      </div>
      <div class="dates">
        <label for="t-from" class="text-caption text-muted">From</label>
        <input id="t-from" v-model="q.from" type="date" class="ot-input" :max="q.to || undefined" />
        <label for="t-to" class="text-caption text-muted">to</label>
        <input id="t-to" v-model="q.to" type="date" class="ot-input" :min="q.from || undefined" />
      </div>
      <v-btn v-if="filtered" variant="text" @click="reset">Clear filters</v-btn>
    </div>

    <v-alert v-if="err" type="error" variant="tonal" density="compact">{{ err }}</v-alert>
    <v-skeleton-loader v-if="!data" type="table" color="surface" />
    <template v-else>
      <div class="text-body-2 text-muted">
        {{ data.total }} {{ data.total === 1 ? 'order' : 'orders' }}
        <template v-for="p in data.paid" :key="p.currency"> · paid {{ money(p.amountMinor, p.currency) }} ({{ p.count }})</template>
      </div>
      <div class="table-scroll">
        <table class="data-table" style="min-width: 1080px">
          <caption class="sr-only">Payment transactions</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Buyer</th>
              <th scope="col">Course</th>
              <th scope="col" class="text-right">Amount</th>
              <th scope="col">Method</th>
              <th scope="col">Status</th>
              <th scope="col">Reference</th>
              <th scope="col">Slip / receipt</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in data.items" :key="r.id" class="clickable" tabindex="0" :aria-label="`Order ${r.orderNo}, open details`" @click="show(r)" @keydown.enter="show(r)">
              <td class="text-no-wrap">
                <div>{{ dateTime(r.createdAt) }}</div>
                <div class="text-caption text-muted mono">#{{ r.orderNo }}</div>
              </td>
              <td>
                <div class="font-weight-medium">{{ r.user.name }}</div>
                <div class="text-caption text-muted">{{ r.user.email }}</div>
              </td>
              <td style="min-width: 180px">{{ r.course.title }}</td>
              <td class="text-right text-no-wrap font-weight-medium">{{ money(r.amountMinor, r.currency) }}</td>
              <td class="text-no-wrap">{{ method(r) }}</td>
              <td><StatusPill :label="statusLabel[r.status]" :tone="statusTone[r.status]" /></td>
              <td class="mono ref">{{ r.reference ?? '—' }}</td>
              <td class="text-no-wrap">
                <a v-if="r.slip?.url" :href="r.slip.url" target="_blank" rel="noopener" class="row-link" @click.stop>View slip</a>
                <span v-else-if="r.slip" class="text-body-2">{{ slipLabel[r.slip.status] }}</span>
                <a v-else-if="r.receiptUrl" :href="r.receiptUrl" target="_blank" rel="noopener" class="row-link" @click.stop>Stripe receipt</a>
                <span v-else class="text-muted">—</span>
                <v-progress-circular v-if="opening === r.id" indeterminate size="14" width="2" class="ml-2" />
              </td>
            </tr>
            <tr v-if="!data.items.length"><td colspan="8" class="text-center text-muted">No orders match these filters.</td></tr>
          </tbody>
        </table>
      </div>
      <v-pagination v-if="data.pages > 1" v-model="q.page" :length="data.pages" density="comfortable" />
    </template>

    <v-dialog :model-value="!!open" max-width="620" scrollable @update:model-value="(v: boolean) => !v && (open = null)">
      <v-card v-if="open" color="surface">
        <v-card-title class="pt-5 px-6 d-flex align-center ga-3">
          <span>Order #{{ open.orderNo }}</span>
          <StatusPill :label="statusLabel[open.status]" :tone="statusTone[open.status]" />
        </v-card-title>
        <v-card-text class="px-6 d-flex flex-column ga-4">
          <dl class="facts">
            <dt>Buyer</dt>
            <dd>{{ open.user.name }}<br /><span class="text-muted">{{ open.user.email }}</span></dd>
            <dt>Course</dt>
            <dd><router-link :to="`/courses/${open.course.slug}`" target="_blank" class="row-link">{{ open.course.title }}</router-link></dd>
            <dt>Amount</dt>
            <dd class="font-weight-medium">{{ money(open.amountMinor, open.currency) }}</dd>
            <dt>Method</dt>
            <dd>{{ method(open) }}<template v-if="open.payNetwork"> · {{ open.payNetwork }}</template></dd>
            <dt>Ordered</dt>
            <dd>{{ dateTime(open.createdAt) }}</dd>
            <dt>Paid</dt>
            <dd>{{ open.paidAt ? dateTime(open.paidAt) : '—' }}</dd>
            <template v-if="open.reference">
              <dt>Reference</dt>
              <dd class="mono ref">{{ open.reference }}</dd>
            </template>
            <template v-if="open.payAddress">
              <dt>Wallet shown</dt>
              <dd class="mono ref">{{ open.payAddress }}</dd>
            </template>
            <dt>Access</dt>
            <dd>
              <template v-if="!open.enrollment">Not enrolled</template>
              <template v-else-if="open.enrollment.suspendedAt">Enrolled, suspended {{ dateTime(open.enrollment.suspendedAt) }}</template>
              <template v-else>Enrolled {{ dateTime(open.enrollment.enrolledAt) }}</template>
            </dd>
          </dl>

          <section v-if="open.provider === 'STRIPE'" aria-labelledby="rcpt-h" class="d-flex flex-column ga-2">
            <h3 id="rcpt-h" class="text-subtitle-2">Stripe receipt</h3>
            <div class="slip">
              <div class="flex-grow-1 text-body-2">
                <template v-if="open.receiptUrl">The receipt Stripe sent the buyer for this payment.</template>
                <template v-else-if="open.status === 'PAID'">Stripe has not given a receipt for this payment.</template>
                <template v-else>Stripe gives a receipt once the payment goes through.</template>
              </div>
              <v-btn v-if="open.receiptUrl" :href="open.receiptUrl" target="_blank" rel="noopener" size="small" variant="outlined" prepend-icon="mdi-open-in-new">View receipt</v-btn>
            </div>
          </section>

          <section v-if="open.slips.length" aria-labelledby="slips-h" class="d-flex flex-column ga-2">
            <h3 id="slips-h" class="text-subtitle-2">Transfer slips</h3>
            <div v-for="s in open.slips" :key="s.id" class="d-flex flex-column ga-2">
              <div class="slip">
                <div class="flex-grow-1">
                  <div class="text-body-2 font-weight-medium">{{ slipLabel[s.status] }} · {{ dateTime(s.createdAt) }}</div>
                  <div v-if="s.txHash" class="text-caption text-muted mono ref">Tx {{ s.txHash }}</div>
                  <div v-if="s.reason" class="text-caption text-muted">Reason: {{ s.reason }}</div>
                  <div v-if="!s.url" class="text-caption text-muted">The slip shows here once an admin approves it.</div>
                </div>
                <v-btn v-if="s.url" :href="s.url" target="_blank" rel="noopener" size="small" variant="outlined" prepend-icon="mdi-open-in-new">Open full size</v-btn>
              </div>
              <a v-if="s.url && s.mime.startsWith('image/')" :href="s.url" target="_blank" rel="noopener" class="slip-img">
                <img :src="s.url" :alt="`Approved transfer slip for order ${open.orderNo}`" />
              </a>
            </div>
            <router-link v-if="open.slips.some((s) => s.status === 'PENDING')" to="/admin/payments/review" class="row-link text-body-2">Check it on the Payment slips page</router-link>
          </section>

          <section v-if="open.revenue.length" aria-labelledby="rev-h" class="d-flex flex-column ga-2">
            <h3 id="rev-h" class="text-subtitle-2">Revenue share</h3>
            <div v-for="r in open.revenue" :key="r.id" class="d-flex justify-space-between text-body-2">
              <span>{{ r.partner }} <span class="text-muted">({{ percentBp(r.percentBp) }}, {{ r.status.toLowerCase() }})</span></span>
              <span class="font-weight-medium">{{ money(r.amountMinor, r.currency) }}</span>
            </div>
          </section>
        </v-card-text>
        <v-card-actions class="px-6 pb-5">
          <v-spacer />
          <v-btn variant="text" @click="open = null">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.dates {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dates .ot-input {
  width: 160px;
}
tr.clickable {
  cursor: pointer;
}
tr.clickable:hover td,
tr.clickable:focus-visible td {
  background: var(--ot-raised);
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.ref {
  font-size: var(--ot-fs-xs, 12px);
  overflow-wrap: anywhere;
  max-width: 200px;
}
.facts {
  display: grid;
  grid-template-columns: 120px 1fr;
  gap: 8px 16px;
  margin: 0;
}
.facts dt {
  color: var(--ot-muted);
  font-size: var(--ot-fs-sm);
}
.facts dd {
  margin: 0;
  font-size: var(--ot-fs-sm);
}
.facts .ref {
  max-width: none;
}
.slip-img {
  display: block;
  border: 1px solid var(--ot-border);
  border-radius: 8px;
  overflow: hidden;
  background: var(--ot-raised);
}
.slip-img img {
  display: block;
  width: 100%;
  max-height: 420px;
  object-fit: contain;
}
.slip {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--ot-border);
  border-radius: 8px;
}
</style>
