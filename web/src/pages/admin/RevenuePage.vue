<script setup lang="ts">
// Revenue sharing (admin): ledger with filters + CSV, balances per partner and currency, mark as paid, payouts.
import { computed, onMounted, ref, watch } from 'vue';
import RevenueTotalsCards from '@/components/revenue/RevenueTotalsCards.vue';
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue';
import PayoutsTable from '@/components/revenue/PayoutsTable.vue';
import PayoutAccountDetails from '@/components/revenue/PayoutAccountDetails.vue';
import RevenueTable from '@/components/revenue/RevenueTable.vue';
import RevenueChart from '@/components/revenue/RevenueChart.vue';
import RevenuePeriod from '@/components/revenue/RevenuePeriod.vue';
import { periodLabel, periodQuery, thisMonth, type Period } from '@/utils/period';
import * as api from '@/api/admin/revenue';
import * as partnersApi from '@/api/admin/partners';
import * as coursesApi from '@/api/admin/courses';
import { errorMessage, fileToBase64 } from '@/api/client';
import type { Payout, PayoutAccount, RevenuePoint, RevenueRow, RevenueTotals } from '@/types';
import { money } from '@/utils/format';

const tab = ref('ledger');
const period = ref<Period>(thisMonth());
const f = ref<api.RevenueQuery>({ course: '', partner: '', currency: '', status: '' });
const q = computed(() => ({ ...f.value, ...periodQuery(period.value) }));
const loadingReport = ref(false);
const rows = ref<RevenueRow[]>([]);
const points = ref<RevenuePoint[]>([]);
const totalRows = ref(0);
const sum = ref<RevenueTotals>({});
const balances = ref<Awaited<ReturnType<typeof api.balances>>>([]);
const payouts = ref<Payout[]>([]);
const partners = ref<partnersApi.PartnerRow[]>([]);
const courses = ref<coursesApi.AdminCourseRow[]>([]);
const pay = ref<{ partnerId: string; partnerName: string; currency: string; amount: number; upTo: string; reference: string; note: string } | null>(null);
const slip = ref<File | null>(null);
const attaching = ref<string | null>(null);
const slipTooBig = (f: File) => f.size > api.SLIP_MAX_MB * 1024 * 1024;
const busy = ref(false);
const err = ref('');
// Wire transfer details of the partner being paid (2026-12-01): undefined = loading, null = not added yet.
const payTo = ref<PayoutAccount | null | undefined>(undefined);
const payToErr = ref('');
watch(
  () => pay.value?.partnerId,
  async (id) => {
    payTo.value = undefined;
    payToErr.value = '';
    err.value = '';
    if (!id) return;
    try {
      const { account } = await partnersApi.payoutAccount(id);
      if (pay.value?.partnerId === id) payTo.value = account;
    } catch (e) {
      if (pay.value?.partnerId === id) payToErr.value = errorMessage(e);
    }
  },
);

async function loadReport() {
  loadingReport.value = true;
  try {
    const r = await api.report(q.value);
    rows.value = r.rows;
    points.value = r.daily;
    totalRows.value = r.total;
    sum.value = r.summary;
  } finally {
    loadingReport.value = false;
  }
}
async function loadAll() {
  await Promise.all([loadReport(), api.balances().then((b) => (balances.value = b)), api.payouts().then((p) => (payouts.value = p))]);
}
onMounted(async () => {
  void loadAll();
  partners.value = await partnersApi.list(true);
  courses.value = (await coursesApi.list({ page: 1 })).items;
});
watch(q, loadReport);
async function markPaid() {
  const p = pay.value!;
  err.value = '';
  if (slip.value && slipTooBig(slip.value)) return void (err.value = `The slip is larger than ${api.SLIP_MAX_MB} MB.`);
  busy.value = true;
  try {
    const payout = await api.markPaid({ partnerId: p.partnerId, currency: p.currency, amountMinor: p.amount, upTo: p.upTo, reference: p.reference || undefined, note: p.note || undefined });
    pay.value = null;
    if (slip.value) {
      try {
        await api.attachSlip(payout.id, { name: slip.value.name, dataBase64: await fileToBase64(slip.value) });
      } catch (e) {
        err.value = `Payout recorded, but the slip did not upload (${errorMessage(e)}). Attach it from the Payouts tab.`;
      }
    }
    slip.value = null;
    await loadAll();
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function attach(p: Payout, f: File) {
  err.value = '';
  if (slipTooBig(f)) return void (err.value = `The slip is larger than ${api.SLIP_MAX_MB} MB.`);
  attaching.value = p.id;
  try {
    await api.attachSlip(p.id, { name: f.name, dataBase64: await fileToBase64(f) });
    payouts.value = await api.payouts();
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    attaching.value = null;
  }
}
</script>

<template>
  <div class="admin-page d-flex flex-column ga-6">
    <AdminPageHeader title="Revenue sharing" subtitle="Ledger entries are created when an order is paid, one per partner, using each partner's share at that moment. USD and THB are kept separate." />
    <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
    <div class="chipbar" role="group" aria-label="Revenue views">
      <button type="button" :aria-pressed="tab === 'ledger'" @click="tab = 'ledger'">Ledger</button>
      <button type="button" :aria-pressed="tab === 'balances'" @click="tab = 'balances'">Balances ({{ balances.length }})</button>
      <button type="button" :aria-pressed="tab === 'payouts'" @click="tab = 'payouts'">Payouts</button>
    </div>
    <template v-if="tab === 'ledger'">
      <RevenuePeriod v-model="period" />
      <div class="filters">
        <div class="grow1">
          <label for="r-p" class="sr-only">Partner</label>
          <select id="r-p" v-model="f.partner" class="ot-select"><option value="">All partners</option><option v-for="p in partners" :key="p.id" :value="p.id">{{ p.name }}</option></select>
        </div>
        <div class="grow1">
          <label for="r-c" class="sr-only">Course</label>
          <select id="r-c" v-model="f.course" class="ot-select"><option value="">All courses</option><option v-for="c in courses" :key="c.id" :value="c.id">{{ c.title }}</option></select>
        </div>
        <div class="grow1">
          <label for="r-cur" class="sr-only">Currency</label>
          <select id="r-cur" v-model="f.currency" class="ot-select"><option value="">All currencies</option><option value="usd">USD</option><option value="thb">THB</option></select>
        </div>
        <div class="grow1">
          <label for="r-s" class="sr-only">Status</label>
          <select id="r-s" v-model="f.status" class="ot-select"><option value="">All statuses</option><option value="UNPAID">Unpaid</option><option value="PAID">Paid</option></select>
        </div>
      </div>
      <div class="text-body-2 text-muted mt-n3">Showing {{ periodLabel(period) }}</div>
      <RevenueTotalsCards :totals="sum" />
      <RevenueChart :points="points" :period="period" :loading="loadingReport" />
      <div class="d-flex justify-end"><v-btn variant="outlined" prepend-icon="mdi-download" @click="api.csv(q)">Export CSV</v-btn></div>
      <p v-if="totalRows > rows.length" class="text-body-2 text-muted ma-0">Showing the latest {{ rows.length.toLocaleString() }} of {{ totalRows.toLocaleString() }} entries. Totals and the chart include all of them; Export CSV has every entry.</p>
      <RevenueTable :rows="rows" show-partner />
    </template>
    <template v-else-if="tab === 'balances'">
      <div v-if="!balances.length" class="panel pa-8 text-center text-body-2 text-muted">Nothing outstanding.</div>
      <table v-else class="data-table">
        <caption class="sr-only">Outstanding balances</caption>
        <thead><tr><th scope="col">Partner</th><th scope="col">Currency</th><th scope="col">Entries</th><th scope="col" class="text-right">Outstanding</th><th scope="col" class="text-right">Action</th></tr></thead>
        <tbody>
          <tr v-for="b in balances" :key="b.partnerId + b.currency">
            <td>{{ b.partnerName }}</td><td>{{ b.currency.toUpperCase() }}</td><td>{{ b.entries }}</td>
            <td class="text-right font-weight-bold">{{ money(b.outstandingMinor, b.currency) }}</td>
            <td class="text-right"><v-btn size="small" color="primary" :disabled="b.outstandingMinor <= 0" @click="pay = { partnerId: b.partnerId, partnerName: b.partnerName, currency: b.currency, amount: b.outstandingMinor, upTo: b.upTo, reference: '', note: '' }">Mark as paid</v-btn></td>
          </tr>
        </tbody>
      </table>
    </template>
    <PayoutsTable v-else :payouts="payouts" show-partner can-attach :attaching="attaching" @attach="attach" />

    <v-dialog :model-value="!!pay" max-width="600" scrollable @update:model-value="(pay = null), (slip = null)">
      <v-card v-if="pay" color="surface" class="pa-2">
        <v-card-title>Mark as paid</v-card-title>
        <v-card-text>
          <div v-if="err" class="callout danger mb-3" role="alert">{{ err }}</div>
          <p class="text-body-2 mb-4">Record that you transferred <b>{{ money(pay.amount, pay.currency) }}</b> to {{ pay.partnerName }}. The unpaid {{ pay.currency.toUpperCase() }} entries in this balance are linked to this payout; sales made since you opened this page stay unpaid for the next one. This does not move money; make the transfer in your bank first.</p>
          <section class="mb-4 d-flex flex-column ga-2" aria-labelledby="wire-h">
            <h3 id="wire-h" class="text-subtitle-2 ma-0">Wire transfer details</h3>
            <v-skeleton-loader v-if="payTo === undefined && !payToErr" type="list-item-two-line" color="surface" />
            <div v-else-if="payToErr" class="callout danger" role="alert">{{ payToErr }}</div>
            <PayoutAccountDetails v-else-if="payTo" :account="payTo" copyable />
            <div v-else class="callout warning">{{ pay.partnerName }} has not added payout details yet. Ask them to add them under Earnings (instructors) or Payouts (partners).</div>
          </section>
          <v-text-field v-model="pay.reference" label="Bank reference (optional)" class="mb-2" />
          <v-text-field v-model="pay.note" label="Note (optional)" />
          <v-file-input
            v-model="slip"
            label="Transfer slip (optional)"
            :accept="api.SLIP_ACCEPT"
            prepend-icon=""
            prepend-inner-icon="mdi-paperclip"
            :hint="`PDF, JPG, PNG or WebP, up to ${api.SLIP_MAX_MB} MB. ${pay.partnerName} can open it from their payouts.`"
            persistent-hint
            clearable
          />
        </v-card-text>
        <v-card-actions><v-spacer /><v-btn variant="text" @click="(pay = null), (slip = null)">Cancel</v-btn><v-btn color="primary" variant="flat" :loading="busy" @click="markPaid">Record payout</v-btn></v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
