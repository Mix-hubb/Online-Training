<script setup lang="ts">
// Instructor profile: rating over all their courses, and the reviews learners wrote on those courses.
import { ref, watch } from 'vue';
import RatingOverview from '@/components/review/RatingOverview.vue';
import ReviewItems from '@/components/review/ReviewItems.vue';
import * as reviewsApi from '@/api/reviews';
import { plural } from '@/utils/format';

const props = defineProps<{ id: string }>();
const data = ref<reviewsApi.ReviewList | null>(null);
const busy = ref(false);
const failed = ref(false);

async function load(page: number) {
  busy.value = true;
  failed.value = false;
  try {
    const next = await reviewsApi.listForInstructor(props.id, page);
    data.value = { ...next, items: page > 1 && data.value ? [...data.value.items, ...next.items] : next.items };
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
watch(
  () => props.id,
  () => {
    data.value = null;
    void load(1);
  },
  { immediate: true },
);
</script>

<template>
  <section id="reviews" class="panel pad" aria-labelledby="ins-reviews-h">
    <div class="d-flex flex-wrap justify-space-between align-baseline ga-2">
      <h2 id="ins-reviews-h">Learner reviews</h2>
      <span v-if="data?.total" class="text-body-2 text-muted">{{ plural(data.total, 'review') }} on all courses</span>
    </div>
    <v-skeleton-loader v-if="!data && busy" type="paragraph" color="surface" />
    <template v-if="data">
      <template v-if="data.total">
        <RatingOverview :summary="data.summary" label="Average of all courses" />
        <ReviewItems :items="data.items" show-course />
        <div v-if="data.page < data.pages"><v-btn variant="outlined" :loading="busy" @click="load(data.page + 1)">Show more reviews</v-btn></div>
      </template>
      <p v-else class="text-body-2 text-muted mb-0">No reviews yet. Learners can review a course after they finish it.</p>
    </template>
    <div v-if="failed" class="callout danger" role="alert">
      <span class="flex-grow-1">The reviews could not be loaded.</span>
      <v-btn size="small" variant="outlined" @click="load(data ? data.page + 1 : 1)">Try again</v-btn>
    </div>
  </section>
</template>

<style scoped>
.pad {
  scroll-margin-top: 96px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
}
</style>
