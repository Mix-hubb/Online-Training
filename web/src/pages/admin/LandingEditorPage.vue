<script setup lang="ts">
// Home page CMS: banners (add, reorder, hide, delete), hero texts, partner logo section, footer contact,
// pinned instructors (2026-11-30: section "instructors" { pinnedIds }, listed first on the home page).
import { computed, onMounted, ref } from 'vue';
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue';
import StatusPill from '@/components/common/StatusPill.vue';
import ImageUpload from '@/components/admin/ImageUpload.vue';
import * as api from '@/api/admin/landing';
import * as insApi from '@/api/admin/instructors';
import { errorMessage } from '@/api/client';
import { useLanding } from '@/composables/useLanding';

const banners = ref<api.Banner[]>([]);
const sections = ref<api.Section[]>([]);
const newImg = ref<string | null>(null);
const newLink = ref('');
const newAlt = ref('');
const err = ref('');
const ok = ref(false);
const adding = ref(false);
// Header, footer and home keep the landing data in memory; load it again from the api after every change.
const { load: reloadLanding } = useLanding();
const MAX_PINS = 24;
const instructors = ref<insApi.InstructorOption[]>([]);
const pickIns = ref<string | null>(null);

async function load() {
  [banners.value, sections.value, instructors.value] = await Promise.all([api.banners(), api.sections(), insApi.options()]);
  for (const key of ['hero', 'partners', 'footer', 'instructors']) if (!sections.value.find((s) => s.key === key)) sections.value.push({ key, content: {}, isVisible: true, order: sections.value.length });
}
onMounted(load);
const sec = (k: string) => computed(() => sections.value.find((s) => s.key === k)!);
const hero = sec('hero');
const partners = sec('partners');
const footer = sec('footer');
const insSec = sec('instructors');
const byId = computed(() => new Map(instructors.value.map((i) => [i.id, i])));
/** Pinned ids still pointing at an approved instructor (one removed or no longer approved drops out on save). */
const pinnedIds = computed<string[]>(() => {
  const raw = insSec.value?.content.pinnedIds;
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string' && byId.value.has(id)) : [];
});
const unpinned = computed(() => instructors.value.filter((i) => !pinnedIds.value.includes(i.id)));
function setPins(ids: string[]) {
  insSec.value.content = { ...insSec.value.content, pinnedIds: ids };
}
function addPin() {
  if (!pickIns.value || pinnedIds.value.length >= MAX_PINS) return;
  setPins([...pinnedIds.value, pickIns.value]);
  pickIns.value = null;
}
function movePin(i: number, d: -1 | 1) {
  const ids = [...pinnedIds.value];
  const j = i + d;
  if (j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  setPins(ids);
}
const unpin = (id: string) => setPins(pinnedIds.value.filter((x) => x !== id));
const field = (s: api.Section, k: string) => String(s.content[k] ?? '');

async function addBanner() {
  if (!newImg.value) return;
  try {
    await api.addBanner({ imageUrl: newImg.value, linkUrl: newLink.value || null, altText: newAlt.value || null, isActive: true });
    newImg.value = null;
    newLink.value = '';
    newAlt.value = '';
    await load();
    void reloadLanding(true);
  } catch (e) {
    err.value = errorMessage(e);
  }
}
async function toggle(b: api.Banner) {
  await api.updateBanner(b.id, { isActive: !b.isActive });
  await load();
  void reloadLanding(true);
}
async function removeBanner(b: api.Banner) {
  await api.removeBanner(b.id);
  await load();
  void reloadLanding(true);
}
async function move(i: number, d: -1 | 1) {
  const ids = banners.value.map((b) => b.id);
  const j = i + d;
  if (j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  banners.value = await api.reorderBanners(ids);
  void reloadLanding(true);
}
async function saveSections() {
  err.value = '';
  try {
    // Drop pins whose instructor is gone, so the save is not refused for them.
    if (insSec.value) setPins(pinnedIds.value);
    sections.value = await api.saveSections(sections.value);
    ok.value = true;
    void reloadLanding(true);
  } catch (e) {
    err.value = errorMessage(e);
  }
}
function setField(s: api.Section, k: string, v: string) {
  s.content = { ...s.content, [k]: v };
}
</script>

<template>
  <div class="admin-page d-flex flex-column ga-6">
    <AdminPageHeader title="Landing page" subtitle="Manage the home page banners and text.">
      <v-btn variant="outlined" to="/">Preview home page</v-btn>
      <v-btn v-if="hero && footer && partners && insSec" color="primary" @click="saveSections">Save changes</v-btn>
    </AdminPageHeader>
    <div v-if="err" class="callout danger" role="alert">{{ err }}</div>

    <section class="panel pa-6 d-flex flex-column ga-4" aria-labelledby="ban-h">
      <div class="d-flex flex-wrap align-center justify-space-between ga-3">
        <h2 id="ban-h" class="h2">Banners</h2>
        <v-btn :variant="adding ? 'outlined' : 'flat'" :color="adding ? undefined : 'primary'" @click="adding = !adding">{{ adding ? 'Cancel' : '+ Add banner' }}</v-btn>
      </div>
      <div v-if="adding" class="add-box">
        <ImageUpload v-model="newImg" kind="banner" :aspect="16 / 9" label="Banner image" />
        <div class="d-flex flex-column ga-1" style="flex: 1 1 260px; min-width: 0">
          <v-text-field v-model="newAlt" label="Description (for screen readers)" />
          <v-text-field v-model="newLink" label="Link (optional)" placeholder="https:// or /courses/..." />
          <v-btn color="primary" :disabled="!newImg" class="align-self-start" @click="addBanner(), (adding = false)">Add banner</v-btn>
        </div>
      </div>
      <div v-if="!banners.length" class="text-body-2 text-muted">No banners. The home page shows the headline below instead.</div>
      <ol v-else class="rows">
        <li v-for="(b, i) in banners" :key="b.id">
          <span class="order">
            <button type="button" class="arrow" :disabled="i === 0" :aria-label="`Move banner ${i + 1} up`" @click="move(i, -1)">▲</button>
            <button type="button" class="arrow" :disabled="i === banners.length - 1" :aria-label="`Move banner ${i + 1} down`" @click="move(i, 1)">▼</button>
          </span>
          <span class="thumb" :style="{ opacity: b.isActive ? 1 : 0.45 }"><img :src="b.imageUrl" alt="" /></span>
          <span class="info">
            <span class="d-block font-weight-bold text-truncate">{{ b.altText || `Banner ${i + 1}` }}</span>
            <span class="d-block text-caption text-muted text-truncate">Links to: {{ b.linkUrl || 'nothing' }}</span>
          </span>
          <StatusPill :label="b.isActive ? 'Showing' : 'Hidden'" :tone="b.isActive ? 'success' : 'neutral'" />
          <span class="text-no-wrap">
            <button type="button" class="row-link" @click="toggle(b)">{{ b.isActive ? 'Hide' : 'Show' }}</button>
            <button type="button" class="row-link danger" @click="removeBanner(b)">Delete</button>
          </span>
        </li>
      </ol>
      <p class="ma-0 text-caption text-muted">Use 16:9 images, 1920 × 1080 px or larger, with the subject near the middle (the edges are cropped on some screens). Banners show in this order on the home page.</p>
    </section>

    <template v-if="hero && footer && partners && insSec">
      <section class="panel pa-6 d-flex flex-column ga-1" aria-labelledby="hero-h">
        <h2 id="hero-h" class="h2 mb-1">Home page text</h2>
        <p class="text-caption text-muted mb-3">Shown at the top of the home page when there are no banners.</p>
        <v-text-field :model-value="field(hero, 'title')" label="Headline" @update:model-value="setField(hero, 'title', $event)" />
        <v-textarea :model-value="field(hero, 'subtitle')" label="Subtext" rows="2" auto-grow @update:model-value="setField(hero, 'subtitle', $event)" />
      </section>

      <section class="panel pa-6 d-flex flex-column ga-3" aria-labelledby="sec-h">
        <h2 id="sec-h" class="h2">Sections on the home page</h2>
        <ul class="rows">
          <li>
            <span class="info font-weight-medium">Partner logos</span>
            <span class="text-caption text-muted d-none d-sm-inline">Which logos and their order are set on the Partners page.</span>
            <v-switch v-model="partners.isVisible" color="primary" hide-details density="compact" :label="partners.isVisible ? 'Visible' : 'Hidden'" class="flex-grow-0" />
          </li>
        </ul>
      </section>

      <section class="panel pa-6 d-flex flex-column ga-3" aria-labelledby="pin-h">
        <div>
          <h2 id="pin-h" class="h2">Pinned instructors</h2>
          <p class="ma-0 mt-1 text-caption text-muted">
            The home page lists these instructors first, in this order, then everyone else by name. Up to {{ MAX_PINS }}. Click Save changes at the top when you are done.
          </p>
        </div>
        <div class="d-flex flex-wrap align-center ga-3">
          <v-autocomplete
            v-model="pickIns"
            :items="unpinned"
            item-title="name"
            item-value="id"
            label="Add an instructor"
            no-data-text="No more approved instructors"
            hide-details
            density="comfortable"
            style="flex: 1 1 260px; max-width: 420px"
          >
            <template #item="{ props: p, item }">
              <v-list-item v-bind="p" :subtitle="item.raw.headline ?? undefined" />
            </template>
          </v-autocomplete>
          <v-btn color="primary" variant="flat" :disabled="!pickIns || pinnedIds.length >= MAX_PINS" @click="addPin">Pin</v-btn>
        </div>
        <div v-if="!pinnedIds.length" class="text-body-2 text-muted">No pinned instructors. The home page lists everyone by name.</div>
        <ol v-else class="rows">
          <li v-for="(id, i) in pinnedIds" :key="id">
            <span class="order">
              <button type="button" class="arrow" :disabled="i === 0" :aria-label="`Move ${byId.get(id)?.name} up`" @click="movePin(i, -1)">▲</button>
              <button type="button" class="arrow" :disabled="i === pinnedIds.length - 1" :aria-label="`Move ${byId.get(id)?.name} down`" @click="movePin(i, 1)">▼</button>
            </span>
            <span class="info">
              <span class="d-block font-weight-bold text-truncate">{{ i + 1 }}. {{ byId.get(id)?.name }}</span>
              <span class="d-block text-caption text-muted text-truncate">{{ byId.get(id)?.headline }}</span>
            </span>
            <button type="button" class="row-link danger" @click="unpin(id)">Unpin</button>
          </li>
        </ol>
      </section>

      <section class="panel pa-6 d-flex flex-column ga-1" aria-labelledby="ft-h">
        <h2 id="ft-h" class="h2 mb-3">Footer and company info</h2>
        <div class="grid2">
          <v-text-field :model-value="field(footer, 'companyName')" label="Company name" @update:model-value="setField(footer, 'companyName', $event)" />
          <v-text-field :model-value="field(footer, 'phone')" label="Phone" placeholder="Phone number" @update:model-value="setField(footer, 'phone', $event)" />
          <v-text-field :model-value="field(footer, 'email')" label="Email" placeholder="Email address" @update:model-value="setField(footer, 'email', $event)" />
          <v-text-field :model-value="field(footer, 'website')" label="Website" placeholder="Website URL" @update:model-value="setField(footer, 'website', $event)" />
        </div>
        <v-textarea :model-value="field(footer, 'address')" label="Address" rows="2" auto-grow placeholder="Company address" @update:model-value="setField(footer, 'address', $event)" />
      </section>
    </template>
    <v-snackbar v-model="ok" :timeout="2500">Saved</v-snackbar>
  </div>
</template>

<style scoped>
.h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
}
.add-box {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  align-items: flex-start;
  padding: 16px;
  border: 1px dashed var(--ot-input-border);
  border-radius: var(--ot-radius-control);
  background: var(--ot-bg);
}
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
}
.rows li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding: 12px 0;
  border-top: 1px solid var(--ot-border);
}
.rows li:last-child {
  border-bottom: 1px solid var(--ot-border);
}
.order {
  display: flex;
  flex: none;
}
/* Move up / down: side by side, each a 44px target. */
.arrow {
  width: var(--ot-control-h);
  height: var(--ot-control-h);
  border: 0;
  border-radius: var(--ot-radius-control);
  background: none;
  cursor: pointer;
  font-size: 11px;
  color: var(--ot-muted);
  transition: background var(--ot-transition), color var(--ot-transition);
}
.arrow:hover:not(:disabled) {
  background: var(--ot-accent-hover);
  color: var(--ot-accent-strong);
}
.arrow:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.thumb {
  width: 128px;
  height: 40px;
  flex: none;
  border-radius: var(--ot-radius-pill);
  background: var(--ot-thumb);
  overflow: hidden;
}
.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.info {
  flex: 1 1 200px;
  min-width: 0;
}
.grid2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  column-gap: 16px;
}
</style>
