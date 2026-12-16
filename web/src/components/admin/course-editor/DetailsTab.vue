<script setup lang="ts">
// Course details form. Prices are typed in major units (e.g. 49.00) and stored in minor units.
import { onMounted, ref, watch } from 'vue';
import ImageUpload from '@/components/admin/ImageUpload.vue';
import VideoUpload from '@/components/admin/VideoUpload.vue';
import IntroVideoPreview from './IntroVideoPreview.vue';
import * as api from '@/api/admin/courses';
// Public lists: instructors use this editor too and cannot open the admin taxonomy routes.
import * as catalog from '@/api/catalog';
import type { Taxon } from '@/types';
import { errorMessage } from '@/api/client';
import type { Level } from '@/types';
import { showSaved } from '@/utils/saveSuccess';

const props = defineProps<{ course: api.AdminCourse | null }>();
const emit = defineEmits<{ saved: [api.AdminCourse] }>();
const f = ref({
  title: '',
  summary: '',
  description: '',
  thumbnailUrl: null as string | null,
  level: 'BEGINNER' as Level,
  categoryId: null as string | null,
  tagIds: [] as string[],
  isFree: false,
  price: '',
  priceThb: '',
  allow4k: false,
});
const outcomes = ref<string[]>(['']);
const cats = ref<Taxon[]>([]);
const tags = ref<Taxon[]>([]);
const busy = ref(false);
const err = ref('');
/** Intro videos uploaded while this editor is open (the course prop still has the old introVideoId). */
const introUploaded = ref(0);
function onIntroUploaded() {
  introUploaded.value++;
  showSaved('Intro video uploaded');
}

watch(
  () => props.course,
  (c) => {
    if (!c) return;
    outcomes.value = c.outcomes.length ? [...c.outcomes] : [''];
    f.value = {
      title: c.title,
      summary: c.summary,
      description: c.description,
      thumbnailUrl: c.thumbnailUrl,
      level: c.level,
      categoryId: c.categoryId,
      tagIds: c.tags.map((t) => t.id),
      isFree: c.isFree,
      price: c.priceMinor ? (c.priceMinor / 100).toFixed(2) : '',
      priceThb: c.priceThbMinor ? (c.priceThbMinor / 100).toFixed(2) : '',
      allow4k: c.allow4k,
    };
  },
  { immediate: true },
);
onMounted(async () => {
  [cats.value, tags.value] = await Promise.all([catalog.categories(true), catalog.tags(true)]);
});
const toMinor = (s: string) => (s.trim() ? Math.round(Number(s) * 100) : 0);

async function save() {
  err.value = '';
  if (!f.value.title.trim()) return void (err.value = 'Add a title.');
  if (!f.value.isFree && toMinor(f.value.price) <= 0 && toMinor(f.value.priceThb) <= 0) return void (err.value = 'Set a price, or mark the course free.');
  busy.value = true;
  const input: api.CourseInput = {
    title: f.value.title.trim(),
    summary: f.value.summary,
    description: f.value.description,
    outcomes: outcomes.value.map((s) => s.trim()).filter(Boolean),
    thumbnailUrl: f.value.thumbnailUrl,
    level: f.value.level,
    categoryId: f.value.categoryId,
    tagIds: f.value.tagIds,
    isFree: f.value.isFree,
    priceMinor: f.value.isFree ? 0 : toMinor(f.value.price),
    priceThbMinor: f.value.isFree ? null : toMinor(f.value.priceThb) || null,
    allow4k: f.value.allow4k,
  };
  try {
    const c = props.course ? await api.update(props.course.id, input) : await api.create(input);
    await showSaved(props.course ? 'Changes saved' : 'Course created'); // the parent leaves the page on 'saved'
    emit('saved', c);
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
    <!-- 2026-12-15: pricing is part of the details form (it was a narrow side column that left empty space), and on
         wide screens the fields pair up in a grid so none runs the full width of the page. -->
    <section class="panel pa-6 ed-grid" aria-label="Course details">
        <v-text-field v-model="f.title" label="Title" maxlength="150" counter class="span-8" />
        <v-select v-model="f.level" label="Level" :items="[{ title: 'Beginner', value: 'BEGINNER' }, { title: 'Intermediate', value: 'INTERMEDIATE' }, { title: 'Advanced', value: 'ADVANCED' }]" class="span-4" />
        <v-select v-model="f.categoryId" label="Category" clearable :items="cats.map((c) => ({ title: c.name, value: c.id }))" class="span-6" />
        <v-autocomplete v-model="f.tagIds" label="Tags" variant="outlined" multiple chips closable-chips :items="tags.map((t) => ({ title: t.name, value: t.id }))" class="span-6" />
        <v-textarea v-model="f.summary" label="Short summary (card text)" rows="2" auto-grow maxlength="300" counter class="span-6" />
        <div class="d-flex flex-column ga-2 mb-5 span-6">
          <span id="price-h" class="lbl">Pricing</span>
          <div class="price-row">
            <div role="radiogroup" aria-labelledby="price-h" class="seg">
              <button type="button" role="radio" :aria-checked="f.isFree" @click="f.isFree = true">Free</button>
              <button type="button" role="radio" :aria-checked="!f.isFree" @click="f.isFree = false">Paid</button>
            </div>
            <span class="text-caption text-muted price-note">{{ f.isFree ? 'Anyone with an account can start this course.' : 'Set at least one price below.' }}</span>
          </div>
          <div v-if="!f.isFree" class="price-row">
            <v-text-field v-model="f.price" label="Price (USD)" type="number" min="0" step="0.01" prefix="$" hint="Card payments" persistent-hint class="price-field" />
            <v-text-field v-model="f.priceThb" label="Price (THB, optional)" type="number" min="0" step="0.01" prefix="฿" hint="Needed for PromptPay and bank transfer" persistent-hint class="price-field" />
          </div>
          <span v-if="!f.isFree" class="text-caption text-muted">Buyers keep the course for good. Payment methods depend on which prices are set.</span>
        </div>
        <v-textarea v-model="f.description" label="Full description" rows="6" auto-grow placeholder="Describe the course" class="span-6" />
        <div class="d-flex flex-column ga-2 span-6">
          <span class="lbl">What learners will learn</span>
          <div v-for="(o, i) in outcomes" :key="i" class="outcome">
            <label :for="`oc-${i}`" class="sr-only">Learning point {{ i + 1 }}</label>
            <input :id="`oc-${i}`" v-model="outcomes[i]" type="text" class="bare" placeholder="One thing learners will be able to do" />
            <button type="button" class="row-link" @click="outcomes.splice(i, 1)">Remove</button>
          </div>
          <button type="button" class="add-link" @click="outcomes.push('')">+ Add item</button>
        </div>
    </section>
    <!-- 2026-12-09: cover and intro video sit under the details, full width, side by side on wide screens. -->
    <div class="ed-media">
      <section class="panel pa-6 d-flex flex-column ga-3" aria-labelledby="cover-h">
        <div>
          <h2 id="cover-h" class="h3">Cover image</h2>
          <p class="text-caption text-muted ma-0 mt-1">Shown on course cards and at the top of the course page.</p>
        </div>
        <ImageUpload v-model="f.thumbnailUrl" kind="cover" large />
      </section>
      <section class="panel pa-6 d-flex flex-column ga-3" aria-labelledby="vid-h">
        <div>
          <h2 id="vid-h" class="h3">Intro video</h2>
          <p class="text-caption text-muted ma-0 mt-1">A short preview anyone can watch on the course page before they enrol.</p>
        </div>
        <template v-if="course && (course.introVideoId || introUploaded)">
          <!-- the clip itself, so it is clear which video is uploaded -->
          <IntroVideoPreview :key="course.id" :course-id="course.id" :uploads="introUploaded" />
          <VideoUpload :init="() => api.introUploadInit(course!.id)" label="Replace video" @uploaded="onIntroUploaded" />
        </template>
        <div v-else class="vid-box">
          <v-icon icon="mdi-video-outline" size="40" aria-hidden="true" />
          <span class="text-body-2 font-weight-medium">{{ course ? 'No intro video yet' : 'Create the course first' }}</span>
          <span class="text-caption">{{ course ? 'Processing takes a few minutes after the upload finishes.' : 'Then you can upload the intro video here.' }}</span>
          <VideoUpload v-if="course" class="mt-2" :init="() => api.introUploadInit(course!.id)" label="Upload intro video" @uploaded="onIntroUploaded" />
        </div>
        <v-switch v-model="f.allow4k" color="primary" hide-details density="compact" label="Allow 4K playback" />
        <span class="text-caption text-muted">Learners get up to 1080p by default. 4K raises storage and delivery cost; confirm with the client first.</span>
      </section>
    </div>
    <div class="d-flex justify-end">
      <v-btn color="primary" size="large" :loading="busy" @click="save">{{ course ? 'Save changes' : 'Create course' }}</v-btn>
    </div>
  </div>
</template>

<style scoped>
.ed-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  column-gap: 20px;
  row-gap: 4px;
  align-items: start;
}
@media (min-width: 960px) {
  .ed-grid {
    grid-template-columns: repeat(12, minmax(0, 1fr));
  }
  .span-4 { grid-column: span 4; }
  .span-6 { grid-column: span 6; }
  .span-8 { grid-column: span 8; }
}
.price-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 16px;
}
.price-row .seg {
  flex: 0 0 200px;
}
.price-field {
  flex: 1 1 180px;
}
.price-note {
  flex: 1 1 160px;
  align-self: center;
}
.ed-media {
  display: grid;
  grid-template-columns: 1fr;
  gap: 24px;
}
@media (min-width: 1000px) {
  .ed-media {
    grid-template-columns: 1fr 1fr;
  }
}
.vid-box {
  aspect-ratio: 16 / 9;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 16px;
  text-align: center;
  border: 2px dashed var(--ot-input-border);
  border-radius: var(--ot-radius-control);
  background: var(--ot-raised);
  color: var(--ot-muted);
}
.vid-box .text-body-2 {
  color: var(--ot-text);
}
.h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.lbl {
  font-size: 13px;
  font-weight: 500;
}
.outcome {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 12px;
  border: 1px solid var(--ot-input-border);
  border-radius: var(--ot-radius-control);
  background: var(--ot-surface);
}
.outcome:focus-within {
  border-color: var(--ot-accent);
}
.bare {
  flex: 1;
  min-width: 0;
  height: var(--ot-control-h);
  border: 0;
  outline: none;
  background: transparent;
  color: var(--ot-text);
  font: inherit;
  font-size: 14px;
}
.add-link {
  align-self: flex-start;
  min-height: var(--ot-control-h);
  padding: 0 var(--ot-space-1-5);
  margin-left: calc(-1 * var(--ot-space-1-5));
  border: 0;
  border-radius: var(--ot-radius-control);
  background: none;
  cursor: pointer;
  font-size: var(--ot-fs-sm);
  font-weight: 500;
  color: var(--ot-accent-strong);
  transition: background var(--ot-transition);
}
.add-link:hover {
  background: var(--ot-accent-hover);
}
.seg {
  display: flex;
  padding: 4px;
  border-radius: var(--ot-radius-control);
  background: var(--ot-bg);
  border: 1px solid var(--ot-border);
}
.seg button {
  flex: 1;
  height: var(--ot-control-h);
  border: 0;
  border-radius: var(--ot-radius-control);
  background: transparent;
  cursor: pointer;
  font-size: 13px;
  color: var(--ot-muted);
}
.seg button[aria-checked='true'] {
  background: var(--ot-accent-tint);
  color: var(--ot-accent-strong);
  font-weight: 600;
}
.seg button:focus-visible {
  outline: 2px solid var(--ot-accent);
}
</style>
