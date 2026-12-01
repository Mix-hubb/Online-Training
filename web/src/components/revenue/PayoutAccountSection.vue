<script setup lang="ts">
// "Payout details": the signed-in instructor's or partner's wire transfer (SWIFT) details (2026-12-01).
// The admin reads them when transferring the money, then records the payout. Shown on the instructor
// Earnings page and the partner Payouts page. Same checks as the API (required fields, SWIFT format, IBAN digits).
import { onMounted, ref } from 'vue';
import PayoutAccountDetails from '@/components/revenue/PayoutAccountDetails.vue';
import * as api from '@/api/payoutAccount';
import { errorMessage } from '@/api/client';
import type { PayoutAccount, PayoutAccountInput } from '@/types';
import { countries } from '@/utils/countries';

const account = ref<PayoutAccount | null>(null);
const loaded = ref(false);
const loadErr = ref('');
const editing = ref(false);
const busy = ref(false);
const err = ref('');
const saved = ref(false);
const form = ref<PayoutAccountInput>(blank());
const countryItems = countries();
const currencies = ['USD', 'THB', 'EUR', 'GBP', 'JPY', 'CNY', 'SGD', 'HKD', 'AUD', 'CAD', 'MYR', 'IDR', 'PHP', 'VND', 'INR', 'KRW'];

function blank(): PayoutAccountInput {
  return {
    accountHolderName: '',
    beneficiaryAddress: '',
    bankName: '',
    bankAddress: null,
    bankCountry: '',
    swiftBic: '',
    accountNumber: '',
    routingCode: null,
    currency: null,
    intermediaryBank: null,
    note: null,
  };
}

function ibanValid(v: string): boolean {
  const s = v.replace(/[\s-]+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  let rest = 0;
  for (const ch of s.slice(4) + s.slice(0, 4)) for (const d of /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55)) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

const rules = {
  required: (v: string | null) => (v ?? '').trim().length >= 2 || 'Required',
  country: (v: string | null) => !!v || 'Required',
  swift: (v: string | null) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test((v ?? '').replace(/\s+/g, '').toUpperCase()) || '8 or 11 letters and digits, e.g. BKKBTHBK',
  account: (v: string | null) => {
    const s = (v ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9 -]{3,40}$/.test(s)) return 'Letters, digits, spaces and dashes (4 to 41 characters)';
    const compact = s.replace(/[\s-]+/g, '');
    return !/^[A-Z]{2}\d{2}/.test(compact) || ibanValid(compact) || 'This IBAN is not valid: please check it';
  },
};

onMounted(async () => {
  try {
    account.value = (await api.mine()).account;
  } catch (e) {
    loadErr.value = errorMessage(e);
  } finally {
    loaded.value = true;
  }
});

function edit() {
  const a = account.value;
  form.value = a
    ? {
        accountHolderName: a.accountHolderName,
        beneficiaryAddress: a.beneficiaryAddress,
        bankName: a.bankName,
        bankAddress: a.bankAddress,
        bankCountry: a.bankCountry,
        swiftBic: a.swiftBic,
        accountNumber: a.accountNumber,
        routingCode: a.routingCode,
        currency: a.currency,
        intermediaryBank: a.intermediaryBank,
        note: a.note,
      }
    : blank();
  err.value = '';
  saved.value = false;
  editing.value = true;
}

async function save(ev: Promise<{ valid: boolean }>) {
  if (!(await ev).valid) return;
  busy.value = true;
  err.value = '';
  try {
    account.value = (await api.save(form.value)).account;
    editing.value = false;
    saved.value = true;
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="panel pa-6 d-flex flex-column ga-4" aria-labelledby="pa-h">
    <div class="d-flex flex-wrap align-center justify-space-between ga-3">
      <div class="d-flex flex-column ga-1" style="min-width: 0; flex: 1 1 320px">
        <h2 id="pa-h" class="section-title my-0">Payout details (wire transfer)</h2>
        <p class="text-body-2 text-muted ma-0">The company pays your earnings by international bank transfer (SWIFT) to this account. Only you and the company's admins can see these details.</p>
      </div>
      <v-btn v-if="loaded && !loadErr && !editing" :variant="account ? 'outlined' : 'flat'" :color="account ? undefined : 'primary'" @click="edit">{{ account ? 'Edit details' : 'Add payout details' }}</v-btn>
    </div>

    <v-skeleton-loader v-if="!loaded" type="paragraph" color="surface" />
    <div v-else-if="loadErr" class="callout danger" role="alert">{{ loadErr }}</div>

    <v-form v-else-if="editing" class="d-flex flex-column ga-1" @submit.prevent="save">
      <v-text-field v-model="form.accountHolderName" label="Account holder name" hint="Exactly as it is on your bank account" persistent-hint maxlength="140" autocomplete="name" :rules="[rules.required]" />
      <v-textarea v-model="form.beneficiaryAddress" label="Account holder address" hint="Your address: street, city, postcode, country" persistent-hint rows="2" auto-grow maxlength="300" autocomplete="street-address" :rules="[rules.required]" />
      <v-text-field v-model="form.bankName" label="Bank name" maxlength="140" :rules="[rules.required]" />
      <v-autocomplete v-model="form.bankCountry" :items="countryItems" label="Bank country" autocomplete="off" :rules="[rules.country]" />
      <v-text-field v-model="form.swiftBic" label="SWIFT / BIC code" hint="8 or 11 characters. Your bank can tell you, or it is in your banking app." persistent-hint maxlength="14" class="mono-input" :rules="[rules.swift]" />
      <v-text-field v-model="form.accountNumber" label="Account number or IBAN" hint="Use the IBAN if your bank has one (Europe, the Middle East and others)" persistent-hint maxlength="41" autocomplete="off" class="mono-input" :rules="[rules.account]" />
      <v-text-field v-model="form.routingCode" label="Routing / sort code (optional)" hint="Only if your bank needs one: ABA routing number (US), sort code (UK), IFSC (India), BSB (Australia)" persistent-hint maxlength="40" class="mono-input" />
      <v-select v-model="form.currency" :items="currencies" label="Account currency (optional)" hint="The currency this bank account holds" persistent-hint clearable />
      <v-textarea v-model="form.bankAddress" label="Bank branch address (optional)" rows="2" auto-grow maxlength="300" />
      <v-textarea v-model="form.intermediaryBank" label="Intermediary bank (optional)" hint="Only if your bank told you to use one: its name and SWIFT code" persistent-hint rows="2" auto-grow maxlength="300" />
      <v-textarea v-model="form.note" label="Note for the admin (optional)" rows="2" auto-grow maxlength="1000" />
      <div v-if="err" class="callout danger mt-2" role="alert">{{ err }}</div>
      <div class="d-flex align-center ga-3 mt-2">
        <v-btn type="submit" color="primary" :loading="busy">Save</v-btn>
        <v-btn variant="text" :disabled="busy" @click="editing = false">Cancel</v-btn>
      </div>
    </v-form>

    <template v-else-if="account">
      <PayoutAccountDetails :account="account" mask-account />
      <span v-if="saved" class="text-caption text-success" role="status">Saved</span>
    </template>
    <div v-else class="callout warning">You have not added payout details yet. Add them so the company can send you your earnings.</div>
  </section>
</template>

<style scoped>
.mono-input :deep(input) {
  font-family: var(--ot-font-mono);
  text-transform: uppercase;
}
</style>
