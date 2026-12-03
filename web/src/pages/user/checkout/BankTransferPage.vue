<script setup lang="ts">
// Bank transfer (spec 15.1) and USDT transfer (2026-12-02): show where to send the money, upload a slip
// (jpg/png/webp, 5 MB; USDT also the transaction hash), see review status.
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import EmptyState from '@/components/common/EmptyState.vue';
import StatusPill from '@/components/common/StatusPill.vue';
import * as ordersApi from '@/api/orders';
import * as payments from '@/api/payments';
import { errorMessage, fileToBase64 } from '@/api/client';
import type { BankDetails, Order, Slip, UsdtWallet } from '@/types';
import { dateTime, payAmount } from '@/utils/format';
import CourseCover from '@/components/course/CourseCover.vue';

const route = useRoute();
const router = useRouter();
const askCancel = ref(false);
const cancelling = ref(false);
const id = String(route.params.orderId);
const order = ref<Order | null>(null);
const bank = ref<BankDetails | null>(null);
const wallet = ref<UsdtWallet | null>(null); // only for the admin's note; the network and address come from the order
const txHash = ref('');
const slips = ref<Slip[]>([]);
const missing = ref(false);
const file = ref<File | null>(null);
const busy = ref(false);
const err = ref('');
const copied = ref(false);

async function load() {
  try {
    [order.value, slips.value] = await Promise.all([ordersApi.order(id), payments.slips(id)]);
    if (order.value.method === 'usdt') wallet.value = await payments.usdtWallet().catch(() => null);
    else bank.value = await payments.bankDetails();
  } catch {
    missing.value = true;
  }
}
onMounted(load);
const isUsdt = computed(() => order.value?.method === 'usdt');
const expired = computed(() => !!order.value?.expired && !pendingSlip.value);
const methodName = computed(() => (isUsdt.value ? 'USDT transfer' : 'bank transfer'));
const ready = computed(() => !!order.value && (isUsdt.value || !!bank.value));
const pendingSlip = computed(() => slips.value.find((s) => s.status === 'PENDING'));
const lastRejected = computed(() => (slips.value[0]?.status === 'REJECTED' ? slips.value[0] : null));
const slipLabel: Record<Slip['status'], string> = { PENDING: 'Being checked', APPROVED: 'Confirmed', REJECTED: 'Not accepted' };
function pickFile(e: Event) {
  file.value = (e.target as HTMLInputElement).files?.[0] ?? null;
}

async function upload() {
  err.value = '';
  const f = file.value;
  if (!f) return;
  if (isUsdt.value && txHash.value.trim() && !/^[A-Za-z0-9]+$/.test(txHash.value.trim())) return void (err.value = 'Paste only the transaction hash (letters and digits).');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) return void (err.value = 'Use a JPG, PNG or WebP image.');
  if (f.size > 5 * 1024 * 1024) return void (err.value = 'The image must be 5 MB or smaller.');
  busy.value = true;
  try {
    await payments.uploadSlip(id, { name: f.name, dataBase64: await fileToBase64(f) }, isUsdt.value ? txHash.value.trim() || undefined : undefined);
    file.value = null;
    txHash.value = '';
    await load();
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
/** No slip under review yet: drop this transfer and go back to the course to pick another way to pay. */
async function cancelTransfer() {
  cancelling.value = true;
  err.value = '';
  try {
    await payments.cancelBankTransfer(id);
    askCancel.value = false;
    await router.push(order.value?.course?.slug ? `/courses/${order.value.course.slug}` : '/profile/orders');
  } catch (e) {
    askCancel.value = false;
    err.value = errorMessage(e);
  } finally {
    cancelling.value = false;
  }
}
async function copy(text: string) {
  await navigator.clipboard.writeText(text).catch(() => undefined);
  copied.value = true;
}
const tone = (s: Slip['status']) => (s === 'APPROVED' ? 'success' : s === 'REJECTED' ? 'danger' : 'warning');
</script>

<template>
  <div class="page bank">
    <EmptyState v-if="missing" class="panel" icon="mdi-receipt-text-remove-outline" title="Order not found" action-label="My orders" action-to="/profile/orders" />
    <v-skeleton-loader v-else-if="!ready || !order" type="article" color="surface" />
    <template v-else>
      <div>
        <h1 class="page-title mb-1">Checkout</h1>
        <p class="page-sub">Pay by {{ methodName }}, then upload your slip. The course opens right away.</p>
      </div>
      <div class="cols">
        <div class="main-col">
          <div v-if="order.status === 'PAID'" class="callout success">
            <span class="flex-grow-1"><strong>Payment confirmed.</strong> Thank you. The course is yours.</span>
            <v-btn color="primary" :to="`/learn/${order.course?.slug}`">Start learning</v-btn>
          </div>
          <div v-else-if="order.status === 'FAILED'" class="callout danger">This order is closed. Start a new purchase from the course page.</div>
          <div v-else-if="expired" class="callout danger" role="alert">
            <span class="flex-grow-1"><strong>This order has expired.</strong> Do not send money for it. Start again from the course page. If you already sent the money, upload the same slip to the new order.</span>
            <v-btn variant="outlined" :to="`/courses/${order.course?.slug}`">Go to the course</v-btn>
          </div>

          <section v-if="isUsdt && !expired" class="panel pa-6 d-flex flex-column ga-4" aria-labelledby="bk">
            <h2 id="bk" class="h2">USDT transfer</h2>
            <StatusPill class="align-self-start" :label="order.status === 'PAID' ? 'Status: paid' : pendingSlip ? 'Status: payment being checked' : 'Status: awaiting slip'" :tone="order.status === 'PAID' ? 'success' : pendingSlip ? 'info' : 'warning'" />
            <p class="text-body-2 text-muted ma-0" style="line-height: 1.6">
              Send at least the amount below from your own wallet or exchange, then upload a screenshot of the transfer. The course opens as soon as you upload it, and we check the payment afterwards.
            </p>
            <div class="callout warning">
              <span>Send <strong>USDT only</strong>, on the <strong>{{ order.payNetwork }}</strong> network. USDT sent on another network, or another coin, is lost and cannot be returned. Exchange and network fees are yours, so the amount that arrives must be at least the amount below.</span>
            </div>
            <dl class="dl">
              <dt>Amount to send</dt>
              <dd class="font-weight-bold">{{ payAmount(order) }}</dd>
              <dt>Network</dt>
              <dd>{{ order.payNetwork }}</dd>
              <dt>Wallet address</dt>
              <dd class="mono d-flex align-center ga-1 addr">{{ order.payAddress }}<v-btn size="x-small" variant="text" icon="mdi-content-copy" aria-label="Copy wallet address" @click="copy(order.payAddress ?? '')" /></dd>
              <dt>Reference</dt>
              <dd class="mono">{{ order.id.slice(-8).toUpperCase() }}</dd>
            </dl>
            <p v-if="wallet?.note" class="text-caption text-muted ma-0">{{ wallet.note }}</p>
          </section>
          <section v-else-if="bank && !expired" class="panel pa-6 d-flex flex-column ga-4" aria-labelledby="bk">
            <h2 id="bk" class="h2">Bank transfer</h2>
            <StatusPill class="align-self-start" :label="order.status === 'PAID' ? 'Status: paid' : pendingSlip ? 'Status: payment being checked' : 'Status: awaiting slip'" :tone="order.status === 'PAID' ? 'success' : pendingSlip ? 'info' : 'warning'" />
            <p class="text-body-2 text-muted ma-0" style="line-height: 1.6">Transfer exactly the amount below, then upload your transfer slip. The course opens as soon as you upload it, and we check the payment afterwards.</p>
            <div v-if="bank.placeholder" class="callout warning">Bank details have not been set by the admin yet. Do not transfer until real details are shown.</div>
            <dl class="dl">
              <dt>Amount to transfer</dt>
              <dd class="font-weight-bold">{{ payAmount(order) }}</dd>
              <dt>Bank</dt>
              <dd>{{ bank.bankName }}</dd>
              <dt>Account name</dt>
              <dd>{{ bank.accountName }}</dd>
              <dt>Account number</dt>
              <dd class="mono d-flex align-center ga-1">{{ bank.accountNumber }}<v-btn size="x-small" variant="text" icon="mdi-content-copy" aria-label="Copy account number" @click="copy(bank.accountNumber)" /></dd>
              <dt>Reference</dt>
              <dd class="mono">{{ order.id.slice(-8).toUpperCase() }}</dd>
            </dl>
            <p v-if="bank.note" class="text-caption text-muted ma-0">{{ bank.note }}</p>
          </section>

          <section v-if="lastRejected && !expired && order.status === 'AWAITING_SLIP' && !pendingSlip" class="panel rejected pa-6 d-flex flex-column ga-2">
            <h2 class="h2" style="color: var(--ot-danger)">Slip not accepted</h2>
            <p class="text-body-2 text-2 ma-0" style="line-height: 1.6"><strong>Reason from our team:</strong> {{ lastRejected.reason || 'No reason given.' }}</p>
            <p class="text-body-2 text-2 ma-0" style="line-height: 1.6">The course is closed until you upload a correct slip. Your progress is saved.</p>
          </section>

          <section v-if="pendingSlip && order.status !== 'PAID'" class="panel pa-6 d-flex flex-column ga-3">
            <h2 class="h2">Slip received. You can start now.</h2>
            <p class="text-body-2 text-muted ma-0" style="line-height: 1.6">We check the payment later and email you when it is confirmed. If the slip or the amount is wrong, the course closes until you send a correct slip.</p>
            <div class="d-flex flex-wrap ga-4 align-center">
              <v-btn color="primary" min-height="48" :to="`/learn/${order.course?.slug}`">Start learning</v-btn>
              <router-link to="/profile/orders" class="link">Go to my orders</router-link>
            </div>
          </section>
          <section v-else-if="order.status === 'AWAITING_SLIP' && !expired" class="panel pa-6 d-flex flex-column ga-4">
            <h2 class="h2">{{ lastRejected ? 'Upload a new slip' : isUsdt ? 'Upload a screenshot of the transfer' : 'Upload your transfer slip' }}</h2>
            <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
            <label class="drop" :class="{ has: file }">
              <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" @change="pickFile" />
              <span class="font-weight-bold text-body-2">{{ file ? file.name : 'Choose your slip image' }}</span>
              <span class="text-caption text-muted">JPG, PNG or WebP, up to 5 MB</span>
              <span class="choose">Choose file</span>
            </label>
            <div v-if="isUsdt">
              <label for="txh" class="d-block text-body-2 font-weight-bold mb-1">Transaction hash (optional)</label>
              <input id="txh" v-model="txHash" type="text" class="ot-input mono" maxlength="200" autocomplete="off" spellcheck="false" placeholder="Paste the TxID from your wallet or exchange" />
              <span class="text-caption text-muted">Also called TxID. It helps us find your transfer faster.</span>
            </div>
            <div class="d-flex flex-wrap ga-2 align-center">
              <v-btn color="primary" min-height="48" :loading="busy" :disabled="!file" @click="upload">Submit slip</v-btn>
              <v-btn variant="text" min-height="48" @click="askCancel = true">Cancel and choose another method</v-btn>
            </div>
          </section>

          <section v-if="slips.length" class="d-flex flex-column ga-3">
            <h2 class="section-title my-0">Uploaded slips</h2>
            <div v-for="s in slips" :key="s.id" class="panel pa-4 d-flex ga-4 align-center">
              <a :href="s.url" target="_blank" rel="noopener"><img :src="s.url" alt="Slip" class="slip-img" /></a>
              <div class="flex-grow-1">
                <div class="text-body-2">{{ dateTime(s.createdAt) }}</div>
                <div v-if="s.txHash" class="text-caption text-muted mono addr">TxID: {{ s.txHash }}</div>
                <div v-if="s.reason" class="text-caption" style="color: var(--ot-danger)">Reason: {{ s.reason }}</div>
              </div>
              <StatusPill :label="slipLabel[s.status]" :tone="tone(s.status)" />
            </div>
          </section>
        </div>

        <aside class="panel summary" aria-label="Order summary">
          <h2 class="h2">Order summary</h2>
          <div class="d-flex ga-3">
            <span class="sthumb"><CourseCover :image-url="order.course?.thumbnailUrl" :title="order.course?.title ?? ''" size="sm" /></span>
            <div class="text-body-2 font-weight-bold" style="line-height: 1.35">{{ order.course?.title }}</div>
          </div>
          <div class="total"><span>Total</span><span>{{ payAmount(order) }}</span></div>
          <p class="text-caption text-muted ma-0" style="line-height: 1.5">One-time payment. You keep the course for good.</p>
        </aside>
      </div>
      <v-snackbar v-model="copied" :timeout="2000">Copied</v-snackbar>
      <v-dialog v-model="askCancel" max-width="420">
        <v-card class="pa-2">
          <v-card-title class="text-h6">Cancel this {{ methodName }}?</v-card-title>
          <v-card-text class="text-body-2">Only cancel if you have not sent any money. You can then choose another way to pay.</v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" @click="askCancel = false">Keep it</v-btn>
            <v-btn color="primary" variant="flat" :loading="cancelling" @click="cancelTransfer">Cancel transfer</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </template>
  </div>
</template>

<style scoped>
.bank {
  max-width: 1100px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.cols {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
  align-items: flex-start;
}
.main-col {
  flex: 2 1 520px;
  min-width: 0;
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
  grid-template-columns: 160px 1fr;
  gap: 10px 16px;
  font-size: 14px;
}
.dl dt {
  color: var(--ot-muted);
}
.dl dd {
  margin: 0;
}
.addr {
  word-break: break-all;
}
.rejected {
  border-color: var(--ot-danger-border);
}
.drop {
  border: 1px dashed var(--ot-input-border);
  border-radius: var(--ot-radius-card);
  padding: 22px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
  background: var(--ot-raised);
  cursor: pointer;
}
.drop.has {
  border-color: var(--ot-accent);
  background: var(--ot-info-bg);
}
.drop:focus-within {
  outline: 2px solid var(--ot-accent);
  outline-offset: 2px;
}
.choose {
  margin-top: 6px;
  font-size: 14px;
  font-weight: 600;
  border: 1px solid var(--ot-input-border);
  border-radius: var(--ot-radius-control);
  padding: 10px 16px;
  background: var(--ot-surface);
  box-shadow: var(--ot-shadow-btn);
}
.link {
  color: var(--ot-accent-strong);
  font-size: 14px;
}
.slip-img {
  width: 64px;
  height: 64px;
  object-fit: cover;
  border-radius: var(--ot-radius-control);
  display: block;
}
.summary {
  flex: 1 1 300px;
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  position: sticky;
  top: 88px;
}
.sthumb {
  width: 88px;
  height: 56px;
  flex: none;
  border-radius: var(--ot-radius-control);
  background: var(--ot-thumb);
  overflow: hidden;
}
.sthumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.total {
  border-top: 1px solid var(--ot-border);
  padding-top: 14px;
  display: flex;
  justify-content: space-between;
  font-size: 15px;
  font-weight: 600;
}
@media (max-width: 600px) {
  .dl {
    grid-template-columns: 1fr;
    gap: 2px;
  }
  .dl dd {
    margin-bottom: 8px;
  }
}
</style>
