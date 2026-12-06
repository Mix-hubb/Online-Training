<script setup lang="ts">
// Profile, top to bottom: who you are (centred), About you, My learning in tabs. Notifications open in a window.
import { computed, onMounted, ref } from 'vue';
import EmptyState from '@/components/common/EmptyState.vue';
import StatusPill from '@/components/common/StatusPill.vue';
import * as certApi from '@/api/certificates';
import * as learningApi from '@/api/learning';
import LearnerDetails from '@/components/common/LearnerDetails.vue';
import IconTabs from '@/components/common/IconTabs.vue';
import ProfileCover from '@/components/common/ProfileCover.vue';
import ProfileIdentity from '@/components/common/ProfileIdentity.vue';
import { useAuthStore } from '@/stores/auth';
import { useNotificationsStore } from '@/stores/notifications';
import type { LearningStatus, MyCourse } from '@/types';
import { date, dateTime, learningStatusLabel } from '@/utils/format';
import CourseCover from '@/components/course/CourseCover.vue';
import ProgressRing from '@/components/common/ProgressRing.vue';

const auth = useAuthStore();
const notes = useNotificationsStore();
const courses = ref<MyCourse[] | null>(null);
const certs = ref<Awaited<ReturnType<typeof certApi.mine>> | null>(null);
type Tab = 'active' | 'done' | 'certs';
const tab = ref<Tab>('active');
const notesOpen = ref(false);
// Certificate pictures (2026-12-07): load state per certificate, so a broken picture shows a fallback.
const picture = ref<Record<string, 'ok' | 'failed'>>({});
const active = computed(() => (courses.value ?? []).filter((c) => c.status !== 'COMPLETED'));
const completed = computed(() => (courses.value ?? []).filter((c) => c.status === 'COMPLETED'));
const shown = computed(() => (tab.value === 'done' ? completed.value : active.value));
const tabs = computed(() => [
  { v: 'active' as const, label: 'Continue learning', icon: 'mdi-book-play-outline', n: active.value.length },
  { v: 'done' as const, label: 'Completed courses', icon: 'mdi-check-decagram-outline', n: completed.value.length },
  { v: 'certs' as const, label: 'Certificates', icon: 'mdi-certificate-outline', n: certs.value?.length ?? 0 },
]);
function openNote(id: string) {
  notesOpen.value = false;
  void notes.markRead(id);
}

onMounted(async () => {
  void notes.refresh();
  [courses.value, certs.value] = await Promise.all([learningApi.myCourses().catch(() => []), certApi.mine().catch(() => [])]);
});
// Edit name and photo (2026-12-02, TID-073): learners only. Instructors and admins edit theirs in their own area.
const savedToast = ref(false);
const staffProfile = computed(() => (auth.user?.role === 'ADMIN' ? '/admin/settings' : auth.user?.role === 'INSTRUCTOR' ? '/instructor/profile' : null));

const tone = (s: LearningStatus) => (s === 'COMPLETED' ? 'success' : s === 'WAITING_FOR_INSTRUCTOR' || s === 'LESSONS_RESTARTED' ? 'warning' : s === 'READY_FOR_TEST' ? 'info' : 'neutral');
function target(c: MyCourse) {
  if (c.status === 'READY_FOR_TEST') return `/learn/${c.course.slug}/quiz`;
  if (c.status === 'WAITING_FOR_INSTRUCTOR' || c.status === 'COMPLETED') return `/learn/${c.course.slug}/result`;
  return `/learn/${c.course.slug}${c.lastLesson ? `?lesson=${c.lastLesson.id}` : ''}`;
}
const action: Record<LearningStatus, string> = {
  IN_PROGRESS: 'Continue',
  READY_FOR_TEST: 'Take the test',
  WAITING_FOR_INSTRUCTOR: 'View status',
  LESSONS_RESTARTED: 'Restart lessons',
  COMPLETED: 'View result',
};
</script>

<template>
  <div class="page profile">
    <section class="panel hero" aria-label="Profile">
      <ProfileCover class="cover-edge">
        <button type="button" class="bell" aria-haspopup="dialog" @click="notesOpen = true">
          <v-icon icon="mdi-bell-outline" size="20" aria-hidden="true" />Notifications<span v-if="notes.unread" class="count alert">{{ notes.unread }}<span class="sr-only"> new</span></span>
        </button>
      </ProfileCover>
      <ProfileIdentity :staff-to="staffProfile" @saved="savedToast = true" />
      <p class="mail">{{ auth.user?.email }}</p>
      <span class="pill success">{{ auth.user?.hasPassword ? 'Email verified' : 'Google account' }}</span>
      <div class="acts">
        <v-btn v-if="auth.user?.hasPassword" variant="outlined" prepend-icon="mdi-lock-outline" to="/account/change-password">Change password</v-btn>
        <v-btn variant="outlined" prepend-icon="mdi-receipt-text-outline" to="/profile/orders">Orders and receipts</v-btn>
      </div>
    </section>

    <LearnerDetails v-if="!staffProfile" />

    <section aria-labelledby="learn-h" class="d-flex flex-column ga-4">
      <h2 id="learn-h" class="page-title mb-0">My learning</h2>
      <IconTabs v-model="tab" :tabs="tabs" labelledby="learn-h" panel="learn-panel" />
      <div id="learn-panel" role="tabpanel" :aria-labelledby="`tab-${tab}`" class="d-flex flex-column ga-4">
        <template v-if="tab !== 'certs'">
          <v-skeleton-loader v-if="!courses" type="list-item-avatar-two-line@3" color="surface" />
          <EmptyState v-else-if="!shown.length && tab === 'done'" class="panel" icon="mdi-check-decagram-outline" title="No completed courses yet" text="Pass the final test of a course and it appears here." />
          <EmptyState v-else-if="!shown.length" class="panel" icon="mdi-school-outline" title="No courses in progress" text="Courses you enrol in appear here." action-label="Browse courses" action-to="/" />
          <article v-for="c in shown" :key="c.enrollmentId" class="row panel">
            <span class="thumb"><CourseCover :image-url="c.course.thumbnailUrl" :title="c.course.title" size="sm" /></span>
            <div class="flex-grow-1 d-flex flex-column ga-2" style="min-width: 0">
              <router-link :to="`/courses/${c.course.slug}`" class="title">{{ c.course.title }}</router-link>
              <div class="d-flex flex-wrap align-center ga-2">
                <StatusPill :label="learningStatusLabel[c.status]" :tone="tone(c.status)" />
                <span v-if="c.cycle > 1" class="pill neutral">Round {{ c.cycle }}</span>
                <span class="text-body-2 text-muted">{{ c.completedLessons }} of {{ c.totalLessons }} lessons · Last activity {{ date(c.lastActivity) }}</span>
              </div>
            </div>
            <ProgressRing :percent="c.percent" :label="`${c.course.title} lesson progress`" />
            <div class="d-flex flex-wrap ga-2">
              <v-btn v-if="c.certificate" variant="outlined" :to="`/certificates/${c.certificate.number}`">Certificate</v-btn>
              <v-btn color="primary" :to="target(c)">{{ action[c.status] }}</v-btn>
            </div>
          </article>
        </template>
        <template v-else>
          <EmptyState v-if="certs && !certs.length" class="panel" icon="mdi-certificate-outline" title="No certificates yet" text="Pass a course's final test to earn one." />
          <div v-else class="certs">
            <div v-for="c in certs ?? []" :key="c.id" class="panel cert pa-5 d-flex flex-column ga-2">
              <!-- The real certificate (same picture as the public page), in place of the icon. Click to open it there. -->
              <router-link :to="`/certificates/${c.number}`" class="paper mb-1" :class="{ wait: picture[c.id] !== 'ok' }" :title="`Open certificate ${c.number}`">
                <span v-if="picture[c.id] === 'failed'" class="paper-fail"><v-icon icon="mdi-certificate-outline" size="32" /></span>
                <img
                  v-else
                  :src="certApi.imageUrl(c.number)"
                  :alt="`Certificate ${c.number}: ${c.course.title}`"
                  width="1682"
                  height="1190"
                  loading="lazy"
                  @load="picture[c.id] = 'ok'"
                  @error="picture[c.id] = 'failed'"
                />
              </router-link>
              <!-- Certificate number: admins only (2026-12-07). Learners see it printed on the certificate. -->
              <div v-if="auth.user?.role === 'ADMIN'" class="text-caption text-muted mono">{{ c.number }}</div>
              <div class="font-weight-bold">{{ c.course.title }}</div>
              <div class="text-caption text-muted">Issued {{ date(c.issuedAt) }}</div>
              <div class="d-flex flex-wrap ga-2 mt-2">
                <v-btn size="small" color="primary" prepend-icon="mdi-download" @click="certApi.downloadPdf(c.id, c.number)">PDF</v-btn>
                <v-btn size="small" variant="outlined" :to="`/certificates/${c.number}`">Public link</v-btn>
              </div>
            </div>
          </div>
        </template>
      </div>
    </section>

    <v-snackbar v-model="savedToast" :timeout="2500">Profile saved</v-snackbar>
    <v-dialog v-model="notesOpen" max-width="520" scrollable>
      <v-card color="surface">
        <div class="notes-head">
          <h2 id="notif-h">Notifications</h2>
          <v-btn v-if="notes.unread" size="small" variant="text" color="primary" @click="notes.markAll()">Mark all read</v-btn>
          <v-btn icon="mdi-close" variant="text" size="small" aria-label="Close" @click="notesOpen = false" />
        </div>
        <v-card-text class="pa-0" tabindex="0" role="region" aria-labelledby="notif-h">
          <EmptyState v-if="!notes.items.length" icon="mdi-bell-outline" title="No notifications yet" text="News about your courses and payments appears here." />
          <component :is="n.link ? 'router-link' : 'div'" v-for="n in notes.items" :key="n.id" :to="n.link ?? undefined" class="note" :class="{ unread: !n.readAt }" @click="n.link ? openNote(n.id) : notes.markRead(n.id)">
            <span class="text-body-2">{{ n.text }}</span>
            <span class="text-caption text-muted">{{ dateTime(n.createdAt) }}</span>
          </component>
        </v-card-text>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.profile {
  max-width: 1120px;
  display: flex;
  flex-direction: column;
  gap: 32px;
}
/* Who you are: centred, the photo sits on the edge of the cover. */
.hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 0 24px 28px;
  overflow: hidden;
  text-align: center;
}
.cover-edge {
  margin: 0 -24px;
}
.bell {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 0;
  border-radius: 22px;
  background: var(--ot-surface);
  color: var(--ot-text);
  box-shadow: var(--ot-shadow-card);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.bell:hover {
  color: var(--ot-accent-strong);
}
.bell:focus-visible {
  outline: 3px solid var(--ot-hl);
  outline-offset: 2px;
}
.mail {
  margin: 0 0 4px;
  font-size: 15px;
  color: var(--ot-muted);
  overflow-wrap: anywhere;
}
.acts {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-top: 16px;
}
.count {
  min-width: 22px;
  padding: 0 6px;
  border-radius: 11px;
  background: var(--ot-border);
  color: var(--ot-text-2);
  font-family: var(--ot-font);
  font-size: 12px;
  font-weight: 700;
  line-height: 22px;
  text-align: center;
}
.count.alert {
  background: var(--ot-danger);
  color: #fff;
}
.notes-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 12px 12px 20px;
  border-bottom: 1px solid var(--ot-border);
}
.notes-head h2 {
  flex: 1;
  margin: 0;
  font-size: 18px;
}
.note:last-child {
  border-bottom: 0;
}
.note {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--ot-border);
  text-decoration: none;
  color: var(--ot-text-2);
  cursor: pointer;
}
.note.unread {
  border-left: 3px solid var(--ot-accent);
  padding-left: 17px;
  background: var(--ot-info-bg);
  color: var(--ot-text);
}
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 18px;
  padding: 18px;
}
.thumb {
  flex: none;
  width: 128px;
  height: 72px;
  border-radius: var(--ot-radius-control);
  background: var(--ot-thumb);
  overflow: hidden;
}
.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.title {
  font-size: 16px;
  font-weight: 600;
  color: var(--ot-text);
  text-decoration: none;
}
.bar {
  flex: 1;
  height: 6px;
  border-radius: var(--ot-radius-pill);
  background: var(--ot-border);
  overflow: hidden;
}
.bar > span {
  display: block;
  height: 6px;
  background: linear-gradient(90deg, var(--ot-accent) 0%, var(--ot-topic-2-fg) 100%);
}
/* Certificate cards: amber ribbon on top */
.cert {
  position: relative;
  overflow: hidden;
}
.cert::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 4px;
  background: linear-gradient(90deg, var(--ot-hl) 0%, #f7cf74 100%);
}
.certs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}
/* The certificate picture inside the card: same paper look as the public page. */
.paper {
  display: block;
  aspect-ratio: 1682 / 1190;
  border: 1px solid var(--ot-border);
  border-radius: var(--ot-radius-control);
  background: var(--ot-raised);
  overflow: hidden;
  transition: box-shadow var(--ot-transition);
}
.paper:hover {
  box-shadow: var(--ot-shadow-card);
}
.paper:focus-visible {
  outline: 3px solid var(--ot-accent);
  outline-offset: 2px;
}
.paper img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.paper.wait img {
  opacity: 0;
}
.paper-fail {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--ot-muted);
}
@media (max-width: 600px) {
  .profile {
    gap: 24px;
  }
  .acts {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr;
  }
}
</style>
