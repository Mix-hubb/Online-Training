<script setup lang="ts">
// Reviews on the course page (spec 17): rating summary, the learner's own review (write / edit / delete once
// the course is completed) and the list of visible reviews, newest first.
import { nextTick, onMounted, ref } from 'vue';
import RatingOverview from './RatingOverview.vue';
import ReviewItems from './ReviewItems.vue';
import StarRating from './StarRating.vue';
import StarInput from './StarInput.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import * as reviewsApi from '@/api/reviews';
import { ApiError, errorMessage } from '@/api/client';
import { plural } from '@/utils/format';
import { showSaved } from '@/utils/saveSuccess';

const props = defineProps<{ slug: string; courseId: string; signedIn: boolean; enrollmentStatus: 'IN_PROGRESS' | 'COMPLETED' | null; preview?: boolean }>();
const emit = defineEmits<{ changed: [] }>();

const data = ref<reviewsApi.ReviewList | null>(null);
const more = ref(false);
const mine = ref<{ canReview: boolean; review: reviewsApi.MyReview | null } | null>(null);
const editing = ref(false);
const rating = ref(0);
const text = ref('');
const busy = ref(false);
const err = ref('');
const askDelete = ref(false);
const saved = ref('');

const MAX = 2000;
async function loadList(fresh = false) {
  try {
    data.value = await reviewsApi.list(props.slug, 1, 5, fresh);
  } catch (e) {
    // Preview of a draft or a course waiting for review: it is not public yet, so it has no reviews.
    if (!(props.preview && e instanceof ApiError && e.status === 404)) throw e;
    const distribution = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    data.value = { summary: { average: null, count: 0, distribution }, items: [], total: 0, page: 1, pageSize: 5, pages: 1 };
  }
}
async function loadMine() {
  if (!props.signedIn || props.preview || !props.enrollmentStatus) return;
  try {
    mine.value = await reviewsApi.mine(props.courseId);
  } catch {
    mine.value = null;
  }
}
onMounted(async () => {
  await Promise.all([loadList(), loadMine()]);
  // Links like /courses/x#reviews (from the result page) arrive before this section exists.
  if (window.location.hash === '#reviews') {
    await nextTick();
    document.getElementById('reviews')?.scrollIntoView({ block: 'start' });
  }
});

async function loadMore() {
  if (!data.value) return;
  more.value = true;
  try {
    const next = await reviewsApi.list(props.slug, data.value.page + 1);
    data.value = { ...next, items: [...data.value.items, ...next.items] };
  } finally {
    more.value = false;
  }
}

function startEdit() {
  rating.value = mine.value?.review?.rating ?? 0;
  text.value = mine.value?.review?.body ?? '';
  err.value = '';
  saved.value = '';
  editing.value = true;
}

async function submit() {
  if (!rating.value) return void (err.value = 'Please choose a star rating.');
  if (!text.value.trim()) return void (err.value = 'Please write a few words about the course.');
  busy.value = true;
  err.value = '';
  try {
    const r = await reviewsApi.save(props.courseId, { rating: rating.value, body: text.value.trim() });
    mine.value = { canReview: true, review: r };
    editing.value = false;
    showSaved('Review saved');
    saved.value = 'Thank you. Your review is saved and will show on the course page once an admin approves it.';
    await loadList(true);
    emit('changed');
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}

async function removeMine() {
  busy.value = true;
  try {
    await reviewsApi.remove(props.courseId);
    mine.value = { canReview: true, review: null };
    askDelete.value = false;
    saved.value = 'Your review was deleted.';
    await loadList(true);
    emit('changed');
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section id="reviews" class="panel pad" aria-labelledby="reviews-h">
    <div class="d-flex flex-wrap justify-space-between align-baseline ga-2">
      <h2 id="reviews-h">Learner reviews</h2>
      <span v-if="data?.summary.count" class="text-body-2 text-muted">{{ plural(data.summary.count, 'review') }}</span>
    </div>

    <v-skeleton-loader v-if="!data" type="paragraph" color="surface" />
    <template v-else>
      <RatingOverview v-if="data.summary.count" :summary="data.summary" label="Course rating" />

      <!-- The learner's own review -->
      <div v-if="mine?.canReview" class="mine">
        <v-alert v-if="saved && !editing" type="success" variant="tonal" density="compact">{{ saved }}</v-alert>
        <form v-if="editing || !mine.review" class="d-flex flex-column ga-3" novalidate @submit.prevent="submit">
          <div class="text-body-1 font-weight-medium">{{ mine.review ? 'Edit your review' : 'You finished this course. How was it?' }}</div>
          <StarInput v-model="rating" />
          <div class="d-flex flex-column ga-1">
            <label for="review-text" class="text-body-2 font-weight-medium">Your review</label>
            <textarea id="review-text" v-model="text" class="ot-input area" rows="4" :maxlength="MAX" placeholder="What did you learn? Who would you recommend it to?" />
            <span class="text-caption text-muted text-right">{{ text.length }} / {{ MAX }}</span>
          </div>
          <v-alert v-if="err" type="error" variant="tonal" density="compact">{{ err }}</v-alert>
          <div class="d-flex flex-wrap ga-3">
            <v-btn type="submit" color="primary" :loading="busy">{{ mine.review ? 'Save changes' : 'Post review' }}</v-btn>
            <v-btn v-if="mine.review" variant="text" @click="editing = false">Cancel</v-btn>
          </div>
          <span class="text-caption text-muted">Your first name and last initial are shown with your review.</span>
        </form>
        <div v-else class="d-flex flex-column ga-2">
          <div class="d-flex flex-wrap align-center ga-2">
            <span class="text-body-2 font-weight-medium">Your review</span>
            <StarRating :value="mine.review.rating" />
          </div>
          <p class="body mb-0">{{ mine.review.body }}</p>
          <div v-if="mine.review.status === 'PENDING'" class="callout" role="status">Waiting for an admin to approve it. Only you can see it until then.</div>
          <div v-else-if="mine.review.status === 'HIDDEN'" class="callout warning" role="status">
            Not published<template v-if="mine.review.hiddenReason">: {{ mine.review.hiddenReason }}</template>. Only you can see it. Edit it to send it for approval again.
          </div>
          <div class="d-flex flex-wrap ga-2">
            <v-btn variant="outlined" size="small" prepend-icon="mdi-pencil-outline" @click="startEdit">Edit</v-btn>
            <v-btn variant="text" size="small" color="error" @click="askDelete = true">Delete</v-btn>
          </div>
        </div>
      </div>
      <p v-else-if="enrollmentStatus === 'IN_PROGRESS'" class="text-body-2 text-muted mb-0">Finish the course to leave a review.</p>

      <ReviewItems v-if="data.items.length" :items="data.items" />
      <p v-else-if="!mine?.canReview" class="text-body-2 text-muted mb-0">No reviews yet. Learners can review the course after they finish it.</p>
      <div v-if="data.page < data.pages">
        <v-btn variant="outlined" :loading="more" @click="loadMore">Show more reviews</v-btn>
      </div>
    </template>

    <ConfirmDialog v-model="askDelete" title="Delete your review?" text="Your rating and text will be removed. You can write a new review later." confirm-label="Delete" danger :loading="busy" @confirm="removeMine" />
  </section>
</template>

<style scoped>
.pad {
  scroll-margin-top: 96px;
  padding: 28px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}
.mine {
  border: 1px solid var(--ot-border);
  border-radius: var(--ot-radius-card);
  background: var(--ot-raised);
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.area {
  height: auto;
  min-height: 112px;
  padding: 10px 14px;
  line-height: 1.55;
  resize: vertical;
}
.body {
  font-size: var(--ot-fs-sm);
  line-height: 1.65;
  color: var(--ot-text-2);
  white-space: pre-line;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .pad {
    padding: 20px;
  }
}
</style>
