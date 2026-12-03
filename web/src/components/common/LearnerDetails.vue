<script setup lang="ts">
// "About you" on the learner's Profile page: their details, how much is filled in, and the form, which takes the place of the answers while editing.
import { computed, nextTick, onMounted, ref } from 'vue';
import DetailsForm from './DetailsForm.vue';
import DetailsList from './DetailsList.vue';
import * as api from '@/api/details';
import { LEARNER, progress, type Details } from '@/utils/details';

const data = ref<Details | null>(null);
const loaded = ref(false);
const editing = ref(false);
const done = computed(() => progress(LEARNER, data.value));
const percent = computed(() => Math.round((done.value.done / done.value.total) * 100));
onMounted(async () => {
  try {
    data.value = await api.learner();
    loaded.value = true;
  } catch {
    /* the section stays hidden; nothing else on the page depends on it */
  }
});
const save = async (d: Details) => {
  data.value = await api.saveLearner(d);
};
const saved = ref(false);
/** Swap answers and form, and keep the keyboard focus where the change happened. */
async function setEditing(on: boolean) {
  editing.value = on;
  await nextTick();
  document.querySelector<HTMLElement>(on ? '#about input' : '#about-edit')?.focus({ preventScroll: on });
  if (!on) document.getElementById('about')?.scrollIntoView({ block: 'nearest' });
}
</script>

<template>
  <section v-if="loaded" id="about" class="panel pa-5 d-flex flex-column ga-4" aria-labelledby="about-h">
    <div class="d-flex flex-wrap align-center justify-space-between ga-3">
      <div class="flex-grow-1">
        <h2 id="about-h" class="section-title my-0">About you</h2>
        <p class="text-body-2 text-muted ma-0 mt-1">Helps our team and instructors support you. Other learners never see it.</p>
      </div>
      <v-btn v-if="!editing" id="about-edit" :color="data ? undefined : 'primary'" :variant="data ? 'outlined' : 'flat'" @click="setEditing(true)">{{ data ? 'Edit' : 'Fill in your details' }}</v-btn>
    </div>
    <div v-if="done.done < done.total" class="d-flex align-center ga-3">
      <v-progress-linear :model-value="percent" color="primary" rounded height="6" aria-label="Details filled in" />
      <span class="text-caption text-muted text-no-wrap">{{ done.done }} of {{ done.total }} filled in</span>
    </div>
    <DetailsForm v-if="editing" cards :sections="LEARNER" :initial="data" :save="save" @saved="setEditing(false), (saved = true)" @cancel="setEditing(false)" />
    <DetailsList v-else-if="data" :sections="LEARNER" :data="data" />
    <v-snackbar v-model="saved" :timeout="2500">Details saved</v-snackbar>
  </section>
</template>

<style scoped>
/* Room for the site header when the page scrolls back here. */
#about {
  scroll-margin-top: 88px;
}
</style>
