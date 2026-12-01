<script setup lang="ts">
// Read-only wire transfer details (2026-12-01): the owner's saved details, and the admin's "Mark as paid" dialog.
// copyable: a copy button on each value (admin, while filling in the bank's transfer form).
// maskAccount: show only the last 4 characters of the account number (owner's summary view).
import { computed, ref } from 'vue';
import type { PayoutAccount } from '@/types';
import { countryName } from '@/utils/countries';
import { date } from '@/utils/format';

const props = defineProps<{ account: PayoutAccount; copyable?: boolean; maskAccount?: boolean }>();
const copied = ref('');

const rows = computed(() => {
  const a = props.account;
  const acct = props.maskAccount && a.accountNumber.length > 4 ? `•••• ${a.accountNumber.slice(-4)}` : a.accountNumber;
  return [
    { key: 'holder', label: 'Account holder', value: a.accountHolderName },
    { key: 'address', label: 'Account holder address', value: a.beneficiaryAddress, multiline: true },
    { key: 'bank', label: 'Bank name', value: a.bankName },
    { key: 'bankAddress', label: 'Bank address', value: a.bankAddress, multiline: true },
    { key: 'country', label: 'Bank country', value: `${countryName(a.bankCountry)} (${a.bankCountry})`, copyValue: a.bankCountry },
    { key: 'swift', label: 'SWIFT / BIC', value: a.swiftBic, mono: true },
    { key: 'account', label: 'Account number / IBAN', value: acct, copyValue: a.accountNumber, mono: true },
    { key: 'routing', label: 'Routing / sort code', value: a.routingCode, mono: true },
    { key: 'currency', label: 'Account currency', value: a.currency },
    { key: 'intermediary', label: 'Intermediary bank', value: a.intermediaryBank, multiline: true },
    { key: 'note', label: 'Note', value: a.note, multiline: true },
  ].filter((r) => r.value);
});

async function copy(key: string, text: string) {
  try {
    await navigator.clipboard.writeText(text);
    copied.value = key;
    setTimeout(() => copied.value === key && (copied.value = ''), 1500);
  } catch {
    /* clipboard blocked: the value is still selectable */
  }
}
</script>

<template>
  <div class="d-flex flex-column ga-2">
    <dl class="details">
      <div v-for="r in rows" :key="r.key" class="row">
        <dt>{{ r.label }}</dt>
        <dd :class="{ mono: r.mono, multi: r.multiline }">
          <span class="val">{{ r.value }}</span>
          <button v-if="copyable" type="button" class="copy" :aria-label="`Copy ${r.label}`" @click="copy(r.key, r.copyValue ?? r.value ?? '')">
            <v-icon :icon="copied === r.key ? 'mdi-check' : 'mdi-content-copy'" size="16" />
          </button>
        </dd>
      </div>
    </dl>
    <span class="text-caption text-muted">Last changed {{ date(account.updatedAt) }}</span>
  </div>
</template>

<style scoped>
.details {
  margin: 0;
  border: 1px solid var(--ot-border);
  border-radius: var(--ot-radius-control);
  overflow: hidden;
}
.row {
  display: grid;
  grid-template-columns: minmax(120px, 38%) minmax(0, 1fr);
  gap: 12px;
  padding: 8px 12px;
  border-top: 1px solid var(--ot-border);
  font-size: 14px;
}
.row:first-child {
  border-top: 0;
}
dt {
  color: var(--ot-muted);
}
dd {
  margin: 0;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  font-weight: 500;
}
.val {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}
.multi .val {
  white-space: pre-line;
}
.copy {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: -4px 0;
  border-radius: var(--ot-radius-control);
  color: var(--ot-muted);
  cursor: pointer;
}
.copy:hover {
  background: var(--ot-accent-hover);
  color: var(--ot-accent-strong);
}
@media (max-width: 520px) {
  .row {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
}
</style>
