<script setup lang="ts">
// Date field ("2026-12-03" or empty) with the site's own calendar instead of the browser's.
import { computed, ref } from 'vue';
import { date } from '@/utils/format';

const props = defineProps<{ id?: string; label: string; min?: string; max?: string; clearable?: boolean }>();
const model = defineModel<string>({ default: '' });
const open = ref(false);
const pad = (n: number) => String(n).padStart(2, '0');
const toDate = (s?: string) => (s ? new Date(`${s}T00:00:00`) : undefined);
const value = computed(() => toDate(model.value) ?? null);
function pick(d: unknown) {
  const x = d instanceof Date ? d : new Date(String(d));
  model.value = `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  open.value = false;
}
</script>

<template>
  <v-menu v-model="open" :close-on-content-click="false" offset="6">
    <template #activator="{ props: a }">
      <button v-bind="a" :id="props.id" type="button" class="ot-input trigger" :aria-label="`${label}: ${date(model) || 'not set'}`">
        <span :class="{ ph: !model }">{{ date(model) || label }}</span>
        <v-icon icon="mdi-calendar-outline" size="18" aria-hidden="true" />
      </button>
    </template>
    <v-card class="cal">
      <v-date-picker :model-value="value" :min="toDate(min)" :max="toDate(max)" color="primary" hide-header show-adjacent-months @update:model-value="pick" />
      <div v-if="clearable && model" class="d-flex justify-end px-3 pb-3"><v-btn variant="text" size="small" @click="(model = ''), (open = false)">Clear date</v-btn></div>
    </v-card>
  </v-menu>
</template>

<style scoped>
.trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  cursor: pointer;
}
.trigger .v-icon {
  color: var(--ot-muted);
}
.ph {
  color: var(--ot-faint);
}
.cal {
  border: 1px solid var(--ot-border);
}
</style>
