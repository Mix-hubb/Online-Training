<script setup lang="ts">
// Public instructor profile (2026-11-27): about, areas of expertise, the documents the instructor chose to show
// (certificates and similar), then the published courses they teach and the reviews, in tabs.
// Laid out like the learner's Profile.
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import CourseCard from '@/components/course/CourseCard.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import IconTabs from '@/components/common/IconTabs.vue';
import ProfileCover from '@/components/common/ProfileCover.vue';
import InstructorReviews from '@/components/instructor/InstructorReviews.vue';
import RatingBadge from '@/components/review/RatingBadge.vue';
import * as api from '@/api/instructors';
import { ApiError } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import type { PublicInstructor } from '@/types';
import { date, initials } from '@/utils/format';

const route = useRoute();
const auth = useAuthStore();
const p = ref<PublicInstructor | null>(null);
const missing = ref(false);
const failed = ref(false);
const tab = ref<'courses' | 'reviews'>('courses');
const tabs = computed(() => [
  { v: 'courses' as const, label: 'Courses', icon: 'mdi-book-play-outline', n: p.value?.courses.length },
  { v: 'reviews' as const, label: 'Learner reviews', icon: 'mdi-star-outline', n: p.value?.rating.count },
]);
async function load() {
  p.value = null;
  tab.value = 'courses';
  missing.value = failed.value = false;
  try {
    const id = String(route.params.id);
    p.value = await api.getOne(id, auth.user?.id === id);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) missing.value = true;
    else failed.value = true;
  }
}
watch(() => route.params.id, load, { immediate: true });
</script>

<template>
  <div class="page profile">
    <router-link :to="{ path: '/', hash: '#instructors' }" class="back">← All instructors</router-link>
    <EmptyState v-if="missing" class="panel" icon="mdi-account-off-outline" title="Instructor not found" text="This profile is not available." />
    <EmptyState v-else-if="failed" icon="mdi-cloud-alert-outline" title="The profile could not be loaded" text="Check your connection and try again." action-label="Try again" @action="load" />
    <v-skeleton-loader v-else-if="!p" type="list-item-avatar-three-line, paragraph, image" color="surface" />
    <template v-else>
      <section class="hero panel" aria-label="Instructor">
        <ProfileCover />
        <img v-if="p.avatarUrl" :src="p.avatarUrl" alt="" class="avatar" referrerpolicy="no-referrer" />
        <span v-else class="avatar ph" aria-hidden="true">{{ initials(p.name) }}</span>
        <div class="who">
          <h1>{{ p.name }}</h1>
          <p v-if="p.headline" class="headline">{{ p.headline }}</p>
          <RatingBadge :rating="p.rating" />
          <div v-if="p.expertise.length" class="tags">
            <span v-for="t in p.expertise" :key="t" class="tag">{{ t }}</span>
          </div>
          <span v-if="p.approvedAt" class="text-caption text-muted">
            <v-icon icon="mdi-check-decagram-outline" size="14" class="mr-1" />Checked by our team · teaching since {{ date(p.approvedAt) }}
          </span>
        </div>
      </section>

      <div v-if="p.bio || p.documents.length" class="cols">
        <section v-if="p.bio" class="panel info" aria-labelledby="about-h">
          <h2 id="about-h"><span class="ic" aria-hidden="true"><v-icon icon="mdi-account-tie-outline" size="18" /></span>About</h2>
          <p class="bio">{{ p.bio }}</p>
        </section>
        <section v-if="p.documents.length" class="panel info" aria-labelledby="docs-h">
          <h2 id="docs-h"><span class="ic" aria-hidden="true"><v-icon icon="mdi-certificate-outline" size="18" /></span>Certificates and documents</h2>
          <ul class="docs">
            <li v-for="d in p.documents" :key="d.id">
              <v-icon :icon="d.mime === 'application/pdf' ? 'mdi-file-pdf-box' : 'mdi-file-certificate-outline'" size="22" class="text-muted" />
              <a :href="d.url" target="_blank" rel="noopener">{{ d.title }}</a>
            </li>
          </ul>
        </section>
      </div>

      <section class="d-flex flex-column ga-4" aria-labelledby="teach-h">
        <h2 id="teach-h" class="page-title mb-0">Learn with {{ p.name }}</h2>
        <IconTabs v-model="tab" :tabs="tabs" labelledby="teach-h" panel="teach-panel" />
        <div id="teach-panel" role="tabpanel" :aria-labelledby="`tab-${tab}`">
          <div v-show="tab === 'courses'">
            <EmptyState v-if="!p.courses.length" class="panel" icon="mdi-book-outline" title="No courses yet" text="New courses from this instructor will appear here." />
            <div v-else class="grid">
              <CourseCard v-for="c in p.courses" :key="c.id" :course="c" />
            </div>
          </div>
          <InstructorReviews v-show="tab === 'reviews'" :id="p.id" />
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.profile {
  max-width: 1120px;
  display: flex;
  flex-direction: column;
  gap: 32px;
}
.back {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  min-height: var(--ot-control-h);
  font-size: var(--ot-fs-sm);
  color: var(--ot-muted);
  text-decoration: none;
}
.back:hover {
  color: var(--ot-text);
  text-decoration: underline;
}
.hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  overflow: hidden;
  text-align: center;
}
.avatar {
  position: relative;
  flex: none;
  width: 154px;
  height: 154px;
  margin-top: -80px;
  border: 5px solid var(--ot-surface);
  border-radius: 50%;
  background: var(--ot-surface);
  box-shadow: var(--ot-shadow-card);
  object-fit: cover;
}
.avatar.ph {
  display: grid;
  place-items: center;
  background: var(--ot-accent-tint);
  color: var(--ot-accent-tint-text);
  font-size: 46px;
  font-weight: 700;
}
.who {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  padding: 16px 24px 28px;
}
h1 {
  margin: 0;
  font-size: 26px;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.headline {
  margin: 0;
  font-size: 17px;
  color: var(--ot-muted);
  line-height: 1.5;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.tag {
  padding: 2px 10px;
  border-radius: var(--ot-radius-pill);
  background: var(--ot-deep);
  color: var(--ot-muted);
  font-size: 12px;
  font-weight: 500;
}
.cols {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: 16px;
}
.cols > :only-child {
  grid-column: 1 / -1;
}
.info {
  overflow: hidden;
}
.info h2 {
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
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--ot-accent);
  color: #fff;
}
.bio {
  margin: 0;
  padding: 16px;
  overflow-wrap: anywhere;
  white-space: pre-line;
  line-height: 1.7;
}
.docs {
  list-style: none;
  margin: 0;
  padding: 4px 16px;
}
.docs li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid var(--ot-border);
}
.docs li:first-child {
  border-top: 0;
}
.docs a {
  color: var(--ot-accent-strong);
  font-weight: 500;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 24px;
}
@media (max-width: 800px) {
  .cols {
    grid-template-columns: 1fr;
  }
  .grid {
    grid-template-columns: 1fr;
  }
}
</style>
