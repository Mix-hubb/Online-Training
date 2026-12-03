<script setup lang="ts">
// Printable receipt of one paid order. Card and PromptPay payments also link to the receipt from Stripe.
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import BrandMark from '@/components/common/BrandMark.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import * as ordersApi from '@/api/orders';
import { useAuthStore } from '@/stores/auth';
import type { Order } from '@/types';
import { dateTime, payAmount } from '@/utils/format';
import { orderMethod, orderNo } from '@/utils/orders';

const auth = useAuthStore();
const route = useRoute();
const order = ref<Order | null>(null);
const missing = ref(false);
onMounted(async () => {
  const o = await ordersApi.order(String(route.params.id)).catch(() => null);
  if (o?.status === 'PAID') order.value = o;
  else missing.value = true;
});
const print = () => window.print();
</script>

<template>
  <div class="page receipt-page">
    <EmptyState v-if="missing" icon="mdi-receipt-text-outline" title="No receipt here" text="A receipt is ready after the payment is confirmed." action-label="Orders and receipts" action-to="/profile/orders" />
    <v-skeleton-loader v-else-if="!order" type="article" color="surface" />
    <template v-else>
      <div class="bar no-print">
        <v-btn variant="text" to="/profile/orders" exact>← Orders and receipts</v-btn>
        <span class="d-flex flex-wrap ga-2">
          <v-btn v-if="order.receiptUrl" variant="outlined" :href="order.receiptUrl" target="_blank" rel="noopener">Stripe receipt</v-btn>
          <v-btn color="primary" @click="print">Print or save PDF</v-btn>
        </span>
      </div>
      <article class="panel sheet">
        <div class="head">
          <span class="brand"><BrandMark :size="32" />Online Training</span>
          <span class="text-right"><h1>Receipt</h1><span class="text-muted mono">{{ orderNo(order) }}</span></span>
        </div>
        <dl>
          <div><dt>Billed to</dt><dd>{{ auth.user?.name }}<br />{{ auth.user?.email }}</dd></div>
          <div><dt>Paid on</dt><dd>{{ dateTime(order.paidAt) }}</dd></div>
          <div><dt>Payment method</dt><dd>{{ orderMethod(order) }}<template v-if="order.payNetwork"> ({{ order.payNetwork }})</template></dd></div>
        </dl>
        <table>
          <thead><tr><th scope="col">Item</th><th scope="col" class="num">Amount</th></tr></thead>
          <tbody><tr><td><strong>{{ order.course?.title }}</strong><br /><span class="text-muted">Online course, one learner</span></td><td class="num">{{ payAmount(order) }}</td></tr></tbody>
          <tfoot><tr><th scope="row">Total paid</th><td class="num">{{ payAmount(order) }}</td></tr></tfoot>
        </table>
        <p class="text-muted">This receipt confirms your payment. It is not a tax invoice. Ask our support team if your company needs one.</p>
      </article>
    </template>
  </div>
</template>

<style scoped>
.receipt-page {
  max-width: 800px;
}
.bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
}
.sheet {
  padding: 40px;
  display: flex;
  flex-direction: column;
  gap: 32px;
  font-size: 14px;
}
.head {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}
.brand {
  display: flex;
  align-items: center;
  align-self: flex-start;
  gap: 10px;
  font-size: 18px;
  font-weight: 700;
}
h1 {
  margin: 0;
  font-size: 24px;
  line-height: 1.2;
}
dl {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
}
dt {
  font-size: 12px;
  color: var(--ot-muted);
}
dd {
  margin: 2px 0 0;
  overflow-wrap: anywhere;
}
table {
  width: 100%;
  border-collapse: collapse;
}
th,
td {
  padding: 12px 0;
  text-align: left;
  vertical-align: top;
  border-bottom: 1px solid var(--ot-border);
}
.num {
  text-align: right;
  white-space: nowrap;
  padding-left: 16px;
}
tfoot th,
tfoot td {
  border: 0;
  font-size: 18px;
  font-weight: 700;
}
p {
  margin: 0;
}
@media (max-width: 600px) {
  .sheet {
    padding: 20px;
  }
}
</style>
