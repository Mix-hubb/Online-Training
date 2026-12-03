<script setup lang="ts">
// Public reviews: author, stars, date and text. showCourse adds the course each review is about.
import StarRating from './StarRating.vue';
import type { PublicReview } from '@/api/reviews';
import { date, initials } from '@/utils/format';

defineProps<{ items: PublicReview[]; showCourse?: boolean }>();
</script>

<template>
  <ul class="list">
    <li v-for="r in items" :key="r.id" class="item">
      <span class="avatar" aria-hidden="true">{{ initials(r.author) }}</span>
      <div class="d-flex flex-column ga-1" style="min-width: 0">
        <div class="d-flex flex-wrap align-center ga-2">
          <span class="font-weight-medium">{{ r.author }}</span>
          <StarRating :value="r.rating" :size="14" />
          <span class="text-caption text-muted">{{ date(r.createdAt) }}{{ r.edited ? ' · edited' : '' }}</span>
        </div>
        <router-link v-if="showCourse" :to="`/courses/${r.course.slug}`" class="course">{{ r.course.title }}</router-link>
        <p class="body mb-0">{{ r.body }}</p>
      </div>
    </li>
  </ul>
</template>

<style scoped>
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}
.item {
  display: flex;
  gap: 14px;
  padding: 16px 0;
  border-top: 1px solid var(--ot-border);
}
.item:first-child {
  border-top: 0;
  padding-top: 4px;
}
.avatar {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 20px;
  background: var(--ot-thumb);
  color: var(--ot-accent-strong);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 600;
}
.body {
  font-size: var(--ot-fs-sm);
  line-height: 1.65;
  color: var(--ot-text-2);
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.course {
  align-self: flex-start;
  font-size: var(--ot-fs-sm);
  font-weight: 600;
  color: var(--ot-accent-strong);
  text-decoration: none;
}
.course:hover {
  text-decoration: underline;
}
</style>
