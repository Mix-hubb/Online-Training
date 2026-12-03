<script setup lang="ts">
// Average rating with the 5..1 star breakdown (course page, instructor profile).
import { computed } from 'vue';
import StarRating from './StarRating.vue';
import type { RatingSummary } from '@/api/reviews';
import { plural } from '@/utils/format';

const props = defineProps<{ summary: RatingSummary; label: string }>();
const bars = computed(() => {
  const s = props.summary;
  return [5, 4, 3, 2, 1].map((n) => {
    const c = s.distribution[String(n) as '1'];
    return { n, c, pct: s.count ? Math.round((c / s.count) * 100) : 0 };
  });
});
</script>

<template>
  <div class="summary">
    <div class="avg">
      <span class="avg-num">{{ summary.average?.toFixed(1) }}</span>
      <StarRating :value="summary.average" :size="20" />
      <span class="text-caption text-muted">{{ label }}</span>
    </div>
    <ul class="dist" aria-label="Rating breakdown">
      <li v-for="b in bars" :key="b.n">
        <span class="dist-label">{{ b.n }} <v-icon icon="mdi-star" size="12" aria-hidden="true" /></span>
        <span class="dist-bar" aria-hidden="true"><span :style="{ width: `${b.pct}%` }" /></span>
        <span class="dist-count text-muted">{{ b.c }}</span>
        <span class="sr-only">{{ plural(b.n, 'star') }}: {{ plural(b.c, 'review') }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px 40px;
}
.avg {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
.avg-num {
  font-family: var(--ot-font-display);
  font-size: 44px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.02em;
}
.dist {
  list-style: none;
  margin: 0;
  padding: 0;
  flex: 1 1 260px;
  max-width: 420px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dist li {
  display: grid;
  grid-template-columns: 34px 1fr 32px;
  align-items: center;
  gap: 10px;
  font-size: var(--ot-fs-sm);
}
.dist-label {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--ot-text-2);
}
.dist-label .v-icon {
  color: var(--ot-star);
}
.dist-bar {
  height: 8px;
  border-radius: var(--ot-radius-pill);
  background: var(--ot-border);
  overflow: hidden;
}
.dist-bar > span {
  display: block;
  height: 100%;
  background: var(--ot-star);
}
.dist-count {
  text-align: right;
}
</style>
