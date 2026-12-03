<script setup lang="ts">
// Search + category, level, price selects, and a row of topic (tag) toggles (mockup).
import OtSelect from '@/components/common/OtSelect.vue';
import type { Taxon } from '@/types';
import type { CourseQuery } from '@/api/catalog';

const model = defineModel<CourseQuery>({ required: true });
defineProps<{ categories: Taxon[]; tags: Taxon[] }>();

const levels = [
  { title: 'All levels', value: '' },
  { title: 'Beginner', value: 'BEGINNER' },
  { title: 'Intermediate', value: 'INTERMEDIATE' },
  { title: 'Advanced', value: 'ADVANCED' },
];
const prices = [
  { title: 'Free and paid', value: '' },
  { title: 'Free', value: 'free' },
  { title: 'Paid', value: 'paid' },
];
function set<K extends keyof CourseQuery>(k: K, v: CourseQuery[K]) {
  model.value = { ...model.value, [k]: v, page: 1 };
}
</script>

<template>
  <div class="d-flex flex-column ga-3">
    <div class="filter-row">
      <div class="f-search">
        <label for="cf-q" class="sr-only">Search courses</label>
        <svg class="mag" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <input id="cf-q" :value="model.q" type="search" class="ot-input" placeholder="Search courses, e.g. hashboard" @input="set('q', ($event.target as HTMLInputElement).value)" />
      </div>
      <div class="f-sel wide">
        <label for="cf-cat" class="sr-only">Category</label>
        <OtSelect id="cf-cat" :model-value="model.category ?? ''" @update:model-value="set('category', $event)" :items="[{ value: '', title: 'All categories' }, ...categories.map((c) => ({ value: c.slug, title: c.name }))]" />
      </div>
      <div class="f-sel">
        <label for="cf-lvl" class="sr-only">Level</label>
        <OtSelect id="cf-lvl" :model-value="model.level ?? ''" @update:model-value="set('level', $event)" :items="levels" />
      </div>
      <div class="f-sel">
        <label for="cf-price" class="sr-only">Price</label>
        <OtSelect id="cf-price" :model-value="model.price ?? ''" @update:model-value="set('price', $event as CourseQuery['price'])" :items="prices" />
      </div>
    </div>
    <div v-if="tags.length" class="d-flex flex-wrap align-center ga-2" role="group" aria-label="Topics">
      <span class="text-body-2 text-muted mr-1">Topics</span>
      <button type="button" class="topic" :class="{ on: !model.tag }" :aria-pressed="!model.tag" @click="set('tag', '')">All</button>
      <button
        v-for="t in tags"
        :key="t.id"
        type="button"
        class="topic"
        :class="{ on: model.tag === t.slug }"
        :aria-pressed="model.tag === t.slug"
        @click="set('tag', model.tag === t.slug ? '' : t.slug)"
      >
        {{ t.name }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.f-search {
  flex: 2 1 320px;
  position: relative;
}
.f-search .ot-input {
  padding-left: 42px;
}
.mag {
  position: absolute;
  left: 14px;
  top: 50%;
  margin-top: -9px;
  color: var(--ot-muted);
  pointer-events: none;
}
.f-sel {
  flex: 1 1 140px;
}
.f-sel.wide {
  flex-basis: 160px;
}
.filter-row :deep(.ot-input) {
  width: 100%;
  height: 46px;
}
.topic {
  font-size: var(--ot-fs-sm);
  padding: 0 var(--ot-space-2);
  border-radius: var(--ot-radius-control);
  border: 1px solid var(--ot-input-border);
  background: var(--ot-surface);
  color: var(--ot-muted);
  cursor: pointer;
  min-height: var(--ot-control-h);
  transition: background var(--ot-transition), border-color var(--ot-transition), color var(--ot-transition);
}
.topic:hover {
  border-color: var(--ot-info-border);
  background: var(--ot-accent-hover);
  color: var(--ot-text);
}
.topic.on {
  border-color: var(--ot-info-border);
  background: var(--ot-accent-tint);
  color: var(--ot-accent-strong);
  font-weight: 600;
}
.topic:focus-visible {
  outline: 2px solid var(--ot-accent);
  outline-offset: 2px;
}
</style>
