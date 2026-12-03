<script setup lang="ts">
// Orders and receipts: one card per order with its course, payment details, what happens next and the receipt.
// ?session_id=... (Stripe return) shows "Confirming payment" until the webhook marks it PAID.
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import CourseCover from '@/components/course/CourseCover.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import StatusPill from '@/components/common/StatusPill.vue';
import * as ordersApi from '@/api/orders';
import { errorMessage } from '@/api/client';
import { useOrderPolling } from '@/composables/useOrderPolling';
import { useSupport } from '@/composables/useSupport';
import type { Order } from '@/types';
import { dateTime, payAmount, transferPath } from '@/utils/format';
import { ORDER_STATE, orderMethod, orderNo, orderState } from '@/utils/orders';

const route = useRoute();
const router = useRouter();
const support = useSupport();
const orders = ref<Order[] | null>(null);
const err = ref('');
const { order: polled, state, start } = useOrderPolling();

async function load() {
  try {
    orders.value = await ordersApi.myOrders();
    err.value = '';
  } catch (e) {
    err.value = errorMessage(e);
  }
}
onMounted(() => {
  void load();
  const sid = route.query.session_id;
  if (typeof sid === 'string' && sid) start(sid);
});
watch(state, (s) => {
  if (s === 'paid' || s === 'failed') void load();
});
function dismiss() {
  state.value = 'idle';
  void router.replace({ query: {} });
}

const rows = computed(() =>
  (orders.value ?? []).map((o) => {
    const st = orderState(o);
    return { o, st, info: ORDER_STATE[st] };
  }),
);
type Filter = 'all' | 'paid' | 'waiting' | 'problem';
const filter = ref<Filter>('all');
const count = (f: Filter) => (f === 'all' ? rows.value.length : rows.value.filter((r) => r.info.group === f).length);
const filters: { v: Filter; t: string }[] = [
  { v: 'all', t: 'All' },
  { v: 'paid', t: 'Paid' },
  { v: 'waiting', t: 'Waiting' },
  { v: 'problem', t: 'Not completed' },
];
const shown = computed(() => (filter.value === 'all' ? rows.value : rows.value.filter((r) => r.info.group === filter.value)));
/** Total paid, kept apart per currency (dollars, baht and USDT are never added together). */
const spent = computed(() => {
  const sums = new Map<string, Order>();
  for (const { o, st } of rows.value) {
    if (st !== 'paid') continue;
    const k = o.method === 'usdt' ? 'usdt' : o.currency;
    const s = sums.get(k);
    sums.set(k, s ? { ...s, amountMinor: s.amountMinor + o.amountMinor } : { ...o });
  }
  return [...sums.values()].map((o) => payAmount(o)).join(' + ') || '–';
});
</script>

<template>
  <div class="page orders">
    <div class="d-flex flex-column ga-1">
      <router-link to="/profile" class="back">← My learning</router-link>
      <h1 class="page-title mb-0">Orders and receipts</h1>
      <p class="page-sub">Every course you bought, how you paid, and the receipt for each payment.</p>
    </div>

    <div v-if="state === 'polling'" class="callout" role="status">
      <v-progress-circular indeterminate size="18" width="2" color="primary" />
      <span><strong>Confirming your payment…</strong> This usually takes a few seconds. Your course unlocks as soon as it is confirmed.</span>
    </div>
    <div v-else-if="state === 'paid'" class="callout success" role="status">
      <span class="flex-grow-1"><strong>Payment confirmed.</strong> {{ polled?.course?.title }} is ready for you.</span>
      <v-btn v-if="polled?.course" color="primary" size="small" :to="`/learn/${polled.course.slug}`">Start learning</v-btn>
      <v-btn size="small" variant="text" icon="mdi-close" aria-label="Dismiss" @click="dismiss" />
    </div>
    <div v-else-if="state === 'failed'" class="callout danger" role="alert">
      <span class="flex-grow-1">The payment did not go through. You have not been charged. Try again from the course page.</span>
      <v-btn size="small" variant="text" icon="mdi-close" aria-label="Dismiss" @click="dismiss" />
    </div>
    <div v-else-if="state === 'timeout'" class="callout warning" role="status">
      <span class="flex-grow-1">It is taking longer than usual. If you were charged, access will appear here shortly. Contact support if it does not.</span>
      <v-btn size="small" variant="text" icon="mdi-close" aria-label="Dismiss" @click="dismiss" />
    </div>

    <div v-if="err" class="callout danger" role="alert">
      <span class="flex-grow-1">{{ err }}</span><v-btn size="small" variant="outlined" @click="load">Try again</v-btn>
    </div>
    <template v-else-if="!orders">
      <v-skeleton-loader v-for="n in 2" :key="n" type="list-item-avatar-three-line" color="surface" class="panel" />
    </template>
    <EmptyState v-else-if="!orders.length" class="panel" icon="mdi-receipt-text-outline" title="No orders yet" text="Paid courses you buy appear here with their receipts." action-label="Browse courses" action-to="/" />
    <template v-else>
      <dl class="panel sums">
        <div><dt>Courses bought</dt><dd>{{ count('paid') }}</dd></div>
        <div><dt>Total paid</dt><dd>{{ spent }}</dd></div>
        <div><dt>Waiting</dt><dd>{{ count('waiting') }}</dd></div>
      </dl>
      <div class="chipbar" role="group" aria-label="Show orders">
        <button v-for="f in filters" :key="f.v" type="button" :aria-pressed="filter === f.v" @click="filter = f.v">{{ f.t }} ({{ count(f.v) }})</button>
      </div>
      <div v-if="!shown.length" class="panel pa-8 text-center text-body-2 text-muted">No orders here.</div>
      <ul v-else class="list">
        <li v-for="{ o, st, info } in shown" :key="o.id" class="panel order">
          <router-link v-if="o.course" :to="`/courses/${o.course.slug}`" class="cover" tabindex="-1" aria-hidden="true">
            <CourseCover :image-url="o.course.thumbnailUrl" :topic="o.course.category" :title="o.course.title" size="sm" />
          </router-link>
          <div class="main">
            <div class="top">
              <div class="names">
                <span v-if="o.course?.category" class="cat">{{ o.course.category }}</span>
                <h2><router-link v-if="o.course" :to="`/courses/${o.course.slug}`">{{ o.course.title }}</router-link></h2>
              </div>
              <div class="amount">
                <strong>{{ payAmount(o) }}</strong>
                <StatusPill :label="info.label" :tone="info.tone" :icon="info.icon" />
              </div>
            </div>
            <dl class="facts">
              <div><dt>Order number</dt><dd class="mono">{{ orderNo(o) }}</dd></div>
              <div><dt>{{ st === 'paid' ? 'Paid on' : 'Ordered on' }}</dt><dd>{{ dateTime(st === 'paid' ? (o.paidAt ?? o.createdAt) : o.createdAt) }}</dd></div>
              <div><dt>Payment method</dt><dd>{{ orderMethod(o) }}</dd></div>
            </dl>
            <div v-if="st === 'checking'" class="callout warning note">
              Slip sent {{ dateTime(o.slip?.createdAt) }}. The course opens as soon as our team approves the payment.
            </div>
            <div v-else-if="st === 'rejected'" class="callout danger note">
              <span><strong>Reason:</strong> {{ o.slip?.reason || 'not given' }}. Send a new slip to get the course.</span>
            </div>
            <div v-else-if="(st === 'failed' || st === 'expired') && o.slip?.reason" class="callout note">Reason: {{ o.slip.reason }}</div>
            <div v-else-if="st === 'paid' && o.courseOpen === false" class="callout warning note">The course is closed for your account. Contact support to find out why.</div>
            <div class="acts">
              <v-btn v-if="st === 'paid' && o.course && o.courseOpen !== false" color="primary" size="small" :to="`/learn/${o.course.slug}`">Go to course</v-btn>
              <v-btn v-if="st === 'paid'" variant="outlined" size="small" prepend-icon="mdi-receipt-text-outline" :to="`/profile/orders/${o.id}/receipt`">Receipt</v-btn>
              <v-btn v-if="st === 'rejected'" color="primary" size="small" :to="transferPath(o)">Send a new slip</v-btn>
              <v-btn v-if="st === 'checking' || (st === 'pending' && o.provider !== 'STRIPE')" variant="outlined" size="small" :to="transferPath(o)">View transfer</v-btn>
              <v-btn v-if="(st === 'failed' || st === 'expired') && o.course && !o.courseOpen" variant="outlined" size="small" :to="`/courses/${o.course.slug}`">Order again</v-btn>
              <v-btn variant="text" size="small" @click="support.show(`Order ${orderNo(o)}: `)">Get help</v-btn>
            </div>
          </div>
        </li>
      </ul>
      <p class="text-body-2 text-muted ma-0">
        Need a tax invoice? <button type="button" class="link" @click="support.show('Tax invoice for order ')">Ask our support team</button> with the order number and your company details.
      </p>
    </template>
  </div>
</template>

<style scoped>
.orders {
  max-width: 1000px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.back {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  min-height: var(--ot-control-h);
  font-size: var(--ot-fs-sm);
  color: var(--ot-muted);
  text-decoration: none;
}
.back:hover {
  color: var(--ot-text);
  text-decoration: underline;
}
dl,
dd {
  margin: 0;
}
dt {
  font-size: var(--ot-fs-xs);
  color: var(--ot-muted);
}
.sums {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
}
.sums > div {
  padding: 16px 20px;
  min-width: 0;
}
.sums > div + div {
  border-left: 1px solid var(--ot-border);
}
.sums dd {
  margin-top: 2px;
  font-size: 20px;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.order {
  display: flex;
  gap: 20px;
  padding: 20px;
}
.cover {
  flex: none;
  width: 190px;
  aspect-ratio: 16 / 9;
  align-self: flex-start;
  border-radius: var(--ot-radius-control);
  overflow: hidden;
}
.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.top {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}
.names {
  min-width: 0;
}
.cat {
  font-size: var(--ot-fs-xs);
  font-weight: 600;
  color: var(--ot-muted);
}
h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
h2 a {
  color: var(--ot-text);
  text-decoration: none;
}
h2 a:hover {
  color: var(--ot-accent-strong);
}
.amount {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  font-size: 18px;
}
.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 32px;
}
.facts dd {
  font-size: var(--ot-fs-sm);
  font-weight: 500;
}
.note {
  padding: 10px 14px;
  font-size: var(--ot-fs-sm);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.link {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  font-weight: 500;
  color: var(--ot-accent-strong);
  cursor: pointer;
}
.link:hover {
  text-decoration: underline;
}
@media (max-width: 640px) {
  .order {
    flex-direction: column;
    padding: 16px;
    gap: 14px;
  }
  .cover {
    width: 100%;
  }
  .top {
    flex-direction: column;
    gap: 10px;
  }
  .amount {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
  .sums > div {
    padding: 12px;
  }
  .sums dd {
    font-size: 16px;
  }
}
</style>
