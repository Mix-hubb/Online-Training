<script setup lang="ts">
// Read view of learner or company details (utils/details.ts). Empty fields are left out unless "all" is set.
import { computed } from 'vue';
import { countryName } from '@/utils/countries';
import type { DetailField, Details, DetailSection } from '@/utils/details';
import { date } from '@/utils/format';

const props = defineProps<{ sections: DetailSection[]; data: Details | null; all?: boolean }>();
function show(f: DetailField): string {
  const v = props.data?.[f.key];
  if (v === null || v === undefined || v === '') return '';
  if (f.type === 'select') return f.options?.[String(v)] ?? String(v);
  if (f.type === 'country') return countryName(String(v));
  if (f.type === 'date') return date(`${v}T00:00:00`);
  return String(v);
}
const shown = computed(() =>
  props.sections.map((s) => ({ title: s.title, icon: s.icon, rows: s.fields.map((f) => ({ f, v: show(f) })).filter((r) => props.all || r.v) })).filter((s) => s.rows.length),
);
</script>

<template>
  <div v-if="!shown.length" class="text-body-2 text-muted">Nothing filled in yet.</div>
  <div v-else class="wrap">
    <div class="cards">
      <section v-for="s in shown" :key="s.title" class="card">
        <h3><span class="ic" aria-hidden="true"><v-icon :icon="s.icon" size="18" /></span>{{ s.title }}</h3>
        <dl>
          <div v-for="r in s.rows" :key="r.f.key" :class="{ wide: r.f.wide }">
            <dt>{{ r.f.label }}</dt>
            <dd :class="{ empty: !r.v }">{{ r.v || 'Not given' }}</dd>
          </div>
        </dl>
      </section>
    </div>
  </div>
</template>

<style scoped>
/* One card per section: label on the left, answer on the right. Follows the width of its own box, not the screen. */
.wrap {
  container-type: inline-size;
}
.cards {
  display: grid;
  gap: 16px;
}
.card {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--ot-border);
  border-radius: var(--ot-radius-card);
  background: var(--ot-surface);
}
h3 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 10px 16px;
  border-bottom: 1px solid var(--ot-border);
  background: var(--ot-info-bg);
  font-size: 15px;
  font-weight: 700;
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
dl {
  margin: 0;
  padding: 4px 16px;
}
dl > div {
  display: grid;
  grid-template-columns: min(40%, 190px) minmax(0, 1fr);
  gap: 4px 16px;
  align-items: baseline;
  padding: 10px 0;
}
dl > div + div {
  border-top: 1px solid var(--ot-border);
}
/* Long answers get the full width under their label. */
dl > .wide {
  grid-template-columns: minmax(0, 1fr);
}
dt {
  font-size: 13px;
  line-height: 1.45;
  color: var(--ot-muted);
}
dd {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--ot-text);
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.wide dd {
  font-weight: 500;
}
dd.empty {
  font-weight: 400;
  color: var(--ot-muted);
}
@container (min-width: 620px) {
  .cards {
    grid-template-columns: 1fr 1fr;
  }
  .card:last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
}
</style>
