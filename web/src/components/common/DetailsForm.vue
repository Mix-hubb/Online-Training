<script setup lang="ts">
// Form for learner details and partner company details, drawn from utils/details.ts.
// "cards" looks like DetailsList (label left, box right), for editing in the same place.
import { ref, useId } from 'vue';
import OtDate from './OtDate.vue';
import { errorMessage } from '@/api/client';
import { countries } from '@/utils/countries';
import type { DetailField, Details, DetailSection } from '@/utils/details';
import * as rules from '@/utils/rules';
import { showSaved } from '@/utils/saveSuccess';

const props = defineProps<{ sections: DetailSection[]; initial: Details | null; save: (d: Details) => Promise<unknown>; cards?: boolean }>();
const emit = defineEmits<{ saved: []; cancel: [] }>();
const fields = props.sections.flatMap((s) => s.fields);
const form = ref<Record<string, string | null>>(
  Object.fromEntries(
    fields.map((f) => {
      const v = props.initial?.[f.key];
      return [f.key, v === null || v === undefined ? (f.type === 'select' || f.type === 'country' ? null : '') : String(v)];
    }),
  ),
);
const uid = useId();
/** In cards the label stands beside the box, so the box has none of its own. */
const inner = (f: DetailField) => (props.cards ? undefined : f.required ? `${f.label} *` : f.label);
const countryItems = countries();
const busy = ref(false);
const err = ref('');
const year = new Date().getFullYear();

const check = (f: DetailField) => [
  (v: string | null) => {
    const s = (v ?? '').trim();
    if (!s) return f.required ? 'Required' : true;
    if (f.type === 'phone') return /^\+?[0-9][0-9 ()-]{5,24}$/.test(s) || 'Digits only, e.g. +66 2 123 4567';
    if (f.type === 'email') return rules.email(s);
    if (f.type === 'year') return (/^\d{4}$/.test(s) && Number(s) >= 1900 && Number(s) <= year - 5) || 'For example 1990';
    return true;
  },
];
async function submit(ev: Promise<{ valid: boolean; errors: { id: string | number }[] }>) {
  const r = await ev;
  if (!r.valid) {
    err.value = 'Check the fields marked in red.';
    return;
  }
  busy.value = true;
  err.value = '';
  try {
    await props.save({ ...form.value });
    showSaved('Details saved');
    emit('saved');
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <v-form class="wrap" :class="{ cards }" @submit.prevent="submit">
    <div class="sections">
      <div v-for="(s, i) in sections" :key="s.title" role="group" :aria-labelledby="`${uid}-s${i}`" class="sec">
        <h3 :id="`${uid}-s${i}`"><span v-if="cards" class="ic" aria-hidden="true"><v-icon :icon="s.icon" size="18" /></span>{{ s.title }}</h3>
        <p v-if="s.text" class="text-body-2 text-muted">{{ s.text }}</p>
        <div class="grid">
          <div v-for="f in s.fields" :key="f.key" class="f" :class="{ wide: f.wide || (cards && f.type === 'date') }">
            <label v-if="cards && f.type !== 'date'" :for="`${uid}-${f.key}`">{{ f.label }}<template v-if="f.required"> *</template></label>
            <v-textarea v-if="f.type === 'area'" v-model="form[f.key]" :id="`${uid}-${f.key}`" :label="inner(f)" :hide-details="cards ? 'auto' : false" rows="2" auto-grow :maxlength="f.max" :hint="f.hint" persistent-hint :rules="check(f)" />
            <v-select
              v-else-if="f.type === 'select'"
              v-model="form[f.key]"
              :id="`${uid}-${f.key}`"
              :label="inner(f)"
              :hide-details="cards ? 'auto' : false"
              :items="Object.entries(f.options ?? {}).map(([value, title]) => ({ value, title }))"
              :clearable="!f.required"
              :rules="check(f)"
            />
            <v-autocomplete v-else-if="f.type === 'country'" :id="`${uid}-${f.key}`" v-model="form[f.key]" :label="inner(f)" :hide-details="cards ? 'auto' : false" :items="countryItems" :clearable="!f.required" autocomplete="off" :rules="check(f)" />
            <div v-else-if="f.type === 'date'" class="day">
              <span class="text-caption text-muted">{{ f.label }}</span>
              <OtDate :model-value="form[f.key] ?? ''" :label="f.label" clearable @update:model-value="form[f.key] = $event" />
            </div>
            <v-text-field
              v-else
              v-model="form[f.key]"
              :id="`${uid}-${f.key}`"
              :label="inner(f)"
              :hide-details="cards ? 'auto' : false"
              :type="f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : 'text'"
              :inputmode="f.type === 'year' ? 'numeric' : undefined"
              :maxlength="f.type === 'phone' ? 26 : f.type === 'year' ? 4 : f.max"
              :autocomplete="f.autocomplete ?? 'off'"
              :hint="f.hint"
              persistent-hint
              :rules="check(f)"
            />
          </div>
        </div>
      </div>
    </div>
    <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
    <div class="acts">
      <v-btn variant="text" :disabled="busy" @click="emit('cancel')">Cancel</v-btn>
      <v-btn type="submit" color="primary" variant="flat" :loading="busy">Save</v-btn>
    </div>
  </v-form>
</template>

<style scoped>
.wrap {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.sections {
  display: grid;
  gap: 24px;
}
.sec {
  min-width: 0;
}
h3 {
  margin: 0 0 12px;
  font-size: 15px;
  font-weight: 700;
}
.sec > p {
  margin: -6px 0 12px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 16px;
}
.wide {
  grid-column: 1 / -1;
}
.day {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
}
.acts {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
@media (max-width: 600px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
/* Cards: the same boxes as DetailsList, with inputs in place of the answers. */
.cards {
  container-type: inline-size;
  gap: 16px;
}
.cards .sections {
  gap: 16px;
}
.cards .sec {
  border: 1px solid var(--ot-accent);
  border-radius: var(--ot-radius-card);
  background: var(--ot-surface);
}
.cards h3 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 10px 16px;
  border-bottom: 1px solid var(--ot-border);
  border-radius: var(--ot-radius-card) var(--ot-radius-card) 0 0;
  background: var(--ot-info-bg);
}
.cards .sec > p {
  margin: 0;
  padding: 12px 16px 0;
}
.ic {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--ot-accent);
  color: #fff;
}
.cards .grid {
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 16px;
}
.cards .f {
  display: grid;
  grid-template-columns: min(40%, 190px) minmax(0, 1fr);
  gap: 4px 16px;
  align-items: start;
}
.cards label {
  padding-top: 12px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ot-muted);
}
.cards .wide {
  grid-template-columns: minmax(0, 1fr);
}
.cards .wide label {
  padding-top: 0;
}
/* Save stays in view while the form is longer than the screen. Centred: the support button sits in the corner. */
.cards .acts {
  position: sticky;
  bottom: 0;
  z-index: 2;
  justify-content: center;
  margin-bottom: -20px;
  padding: 12px 0;
  border-top: 1px solid var(--ot-border);
  background: var(--ot-surface);
}
@container (min-width: 620px) {
  .cards .sections {
    grid-template-columns: 1fr 1fr;
  }
  .cards .sec:last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
}
@container (max-width: 420px) {
  .cards .f {
    grid-template-columns: minmax(0, 1fr);
  }
  .cards label {
    padding-top: 0;
  }
}
</style>
