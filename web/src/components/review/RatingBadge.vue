<script setup lang="ts">
// Compact rating for cards: star, average and number of reviews.
import type { Rating } from '@/types';
import { plural } from '@/utils/format';

defineProps<{ rating?: Rating }>();
</script>

<template>
  <span v-if="rating?.count" class="rating">
    <v-icon icon="mdi-star" size="16" aria-hidden="true" />
    <strong>{{ rating.average?.toFixed(1) }}</strong>
    <span class="sr-only">out of 5,</span>
    <span class="n">({{ plural(rating.count, 'review') }})</span>
  </span>
  <span v-else class="rating none"><v-icon icon="mdi-star-outline" size="16" aria-hidden="true" />No reviews yet</span>
</template>

<style scoped>
.rating {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--ot-fs-sm);
  color: var(--ot-text);
  font-variant-numeric: tabular-nums;
}
.rating .v-icon {
  color: var(--ot-star);
}
.n,
.none {
  color: var(--ot-muted);
}
.none .v-icon {
  color: var(--ot-faint);
}
</style>
