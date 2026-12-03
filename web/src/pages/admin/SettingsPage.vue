<script setup lang="ts">
import { onMounted, ref } from 'vue';
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue';
import AccountIdentityForm from '@/components/common/AccountIdentityForm.vue';
import * as api from '@/api/admin/settings';
import { errorMessage } from '@/api/client';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
const b = ref({ bankName: '', accountName: '', accountNumber: '', note: '' });
const placeholder = ref(false);
const busy = ref(false);
const ok = ref(false);
const err = ref('');
// USDT wallet (2026-12-02). Not set: learners cannot pick USDT.
const u = ref({ network: '', address: '', note: '' });
const networks = ref<string[]>([]);
const usdtOn = ref(false);
const uBusy = ref(false);
const uErr = ref('');
const askRemove = ref(false);
function showUsdt(d: api.UsdtSettings) {
  networks.value = d.networks;
  usdtOn.value = !!d.wallet;
  u.value = d.wallet ? { network: d.wallet.network, address: d.wallet.address, note: d.wallet.note ?? '' } : { network: '', address: '', note: '' };
}
async function saveUsdt() {
  uErr.value = '';
  if (!u.value.network || !u.value.address.trim()) return void (uErr.value = 'Choose the network and paste the wallet address.');
  uBusy.value = true;
  try {
    showUsdt(await api.saveUsdtWallet({ network: u.value.network, address: u.value.address.trim(), note: u.value.note.trim() || undefined }));
    ok.value = true;
  } catch (e) {
    uErr.value = errorMessage(e);
  } finally {
    uBusy.value = false;
  }
}
async function removeUsdt() {
  uBusy.value = true;
  uErr.value = '';
  try {
    showUsdt(await api.removeUsdtWallet());
    askRemove.value = false;
  } catch (e) {
    uErr.value = errorMessage(e);
  } finally {
    uBusy.value = false;
  }
}
onMounted(async () => {
  void api.usdtWallet().then(showUsdt).catch((e) => (uErr.value = errorMessage(e)));
  const d = await api.bankDetails();
  placeholder.value = d.placeholder;
  b.value = d.placeholder ? { bankName: '', accountName: '', accountNumber: '', note: '' } : { bankName: d.bankName, accountName: d.accountName, accountNumber: d.accountNumber, note: d.note ?? '' };
});
async function save() {
  err.value = '';
  if (!b.value.bankName.trim() || !b.value.accountName.trim() || !b.value.accountNumber.trim()) return void (err.value = 'Fill in bank, account name and number.');
  busy.value = true;
  try {
    const d = await api.saveBankDetails({ ...b.value, note: b.value.note || undefined });
    placeholder.value = d.placeholder;
    ok.value = true;
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div class="admin-page d-flex flex-column ga-6">
    <AdminPageHeader title="Settings" subtitle="Your own account, and where learners send money when they pay by bank transfer or USDT." />
    <div class="two">
      <section id="account" class="panel pa-6 d-flex flex-column ga-4" aria-labelledby="acc-h">
        <div>
          <h2 id="acc-h" class="h2">My account</h2>
          <p class="text-body-2 text-muted ma-0 mt-1">Your name and photo, shown in support messages and the admin area. Only this admin account changes.</p>
        </div>
        <AccountIdentityForm hint="Shown to learners in support messages" />
      </section>
      <section class="panel pa-6">
        <h2 class="h2 mb-1">Payment and video services</h2>
        <p class="text-body-2 text-muted mb-0">Stripe, Bunny Stream/Storage, Resend and Google sign-in are set with environment variables on the server, not here.</p>
      </section>
    </div>
    <h2 class="section-label">Site settings</h2>
    <div class="two">
      <section class="panel pa-6 d-flex flex-column ga-1" aria-labelledby="bank-h">
        <h2 id="bank-h" class="h2">Bank transfer details</h2>
        <p class="text-body-2 text-muted mb-4">Shown to learners who choose bank transfer (THB).</p>
        <v-alert v-if="placeholder" type="warning" variant="tonal" density="compact" class="mb-4">Not set yet. Learners see a warning not to transfer until you add real details.</v-alert>
        <v-alert v-if="err" type="error" variant="tonal" density="compact" class="mb-4">{{ err }}</v-alert>
        <v-text-field v-model="b.bankName" label="Bank" class="mb-2" />
        <v-text-field v-model="b.accountName" label="Account name" class="mb-2" />
        <v-text-field v-model="b.accountNumber" label="Account number" class="mb-2" />
        <v-textarea v-model="b.note" label="Instructions for learners (optional)" rows="2" auto-grow variant="outlined" />
        <div class="d-flex flex-wrap align-center justify-space-between ga-3">
          <span class="text-caption text-muted">{{ placeholder ? 'Real details are not set yet. Learners see placeholders until you save.' : 'Learners see these details on the bank transfer page.' }}</span>
          <v-btn color="primary" :loading="busy" @click="save">Save</v-btn>
        </div>
      </section>
      <section class="panel pa-6 d-flex flex-column ga-1" aria-labelledby="usdt-h">
        <h2 id="usdt-h" class="h2">USDT wallet</h2>
        <p class="text-body-2 text-muted mb-4">
          Learners who choose USDT send the course's US dollar price as the same number of USDT to this address, then upload a screenshot. You check it on
          <strong>Payment slips</strong>. Leave it empty to not offer USDT.
        </p>
        <v-alert v-if="!usdtOn" type="info" variant="tonal" density="compact" class="mb-4">Not set. Learners do not see USDT at checkout.</v-alert>
        <v-alert v-if="uErr" type="error" variant="tonal" density="compact" class="mb-4">{{ uErr }}</v-alert>
        <v-select v-model="u.network" :items="networks" label="Network" class="mb-2" hint="Learners must send on this network. Check it matches your wallet." persistent-hint />
        <v-text-field v-model="u.address" label="Wallet address" class="mb-2 mono" spellcheck="false" autocomplete="off" :maxlength="120" />
        <v-textarea v-model="u.note" label="Instructions for learners (optional)" rows="2" auto-grow variant="outlined" :maxlength="500" />
        <div class="d-flex flex-wrap align-center justify-space-between ga-3">
          <span class="text-caption text-muted">Check the address twice. Money sent to a wrong address cannot be recovered. Orders keep the address they were shown.</span>
          <div class="d-flex ga-2">
            <v-btn v-if="usdtOn" variant="text" color="error" :disabled="uBusy" @click="askRemove = true">Stop offering USDT</v-btn>
            <v-btn color="primary" :loading="uBusy" @click="saveUsdt">Save</v-btn>
          </div>
        </div>
      </section>
    </div>
    <ConfirmDialog v-model="askRemove" title="Stop offering USDT?" confirm-label="Stop offering" :loading="uBusy" @confirm="removeUsdt">
      Learners will no longer see USDT at checkout. Orders already started keep their address, and their slips can still be checked.
    </ConfirmDialog>
    <v-snackbar v-model="ok" :timeout="2500">Saved</v-snackbar>
  </div>
</template>

<style scoped>
.two {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 480px), 1fr));
  gap: 24px;
}
.two .v-alert {
  flex: none;
}
.section-label {
  margin: 8px 0 -8px;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ot-muted);
}
.h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}
</style>
