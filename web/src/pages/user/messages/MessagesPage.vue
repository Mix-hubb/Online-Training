<script setup lang="ts">
// Learner messages: private questions to the instructors of the courses they take.
// The support team is NOT here: it has its own round button on every page (SupportBubble, 2026-12-03).
// ?course=<id> ("Ask the instructor") opens the dialog for that course only, with no other receiver to pick.
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ChatWorkspace from '@/components/chat/ChatWorkspace.vue';
import MessageComposer from '@/components/chat/MessageComposer.vue';
import * as chatApi from '@/api/chat';
import * as learningApi from '@/api/learning';
import { errorMessage } from '@/api/client';
import { useSupport } from '@/composables/useSupport';
import type { MyCourse } from '@/types';
import { initials } from '@/utils/format';

const route = useRoute();
const router = useRouter();
const support = useSupport();
const dialog = ref(false);
/** Opened from a course: the course cannot be changed. */
const locked = ref(false);
const to = ref<string | null>(null);
const subject = ref('');
const all = ref<MyCourse[]>([]);
const courses = computed(() => all.value.filter((c) => c.instructors?.length));
const target = computed(() => all.value.find((c) => c.course.id === to.value) ?? null);
const busy = ref(false);
const err = ref('');
const ws = ref<InstanceType<typeof ChatWorkspace> | null>(null);

const loadThreads = async () => (await chatApi.myThreads()).filter((t) => t.type === 'COURSE');
// Notifications about a support reply point here: show that conversation in the support chat.
watch(
  () => route.params.threadId,
  async (id) => {
    if (!id) return;
    const t = (await chatApi.myThreads().catch(() => [])).find((x) => x.id === id);
    if (t?.type !== 'SUPPORT' || route.params.threadId !== id) return;
    await router.replace('/messages');
    support.show('', t.id);
  },
  { immediate: true },
);

function compose(courseId: string | null) {
  locked.value = !!courseId;
  to.value = courseId ?? (courses.value.length === 1 ? courses.value[0].course.id : null);
  subject.value = courseId ? `Question about ${target.value?.course.title ?? 'the course'}`.slice(0, 150) : '';
  err.value = '';
  dialog.value = true;
}
onMounted(async () => {
  const wanted = route.query.course;
  all.value = await learningApi.myCourses().catch(() => []);
  if (!wanted) return;
  void router.replace({ query: {} });
  const c = all.value.find((x) => x.course.id === wanted);
  if (!c) return;
  if (c.instructors?.length) compose(c.course.id);
  else support.show(`Question about "${c.course.title}": `); // nobody teaches this course yet
});

async function start(m: chatApi.MessageInput) {
  err.value = '';
  if (!to.value) return void (err.value = 'Choose the course.');
  if (!subject.value.trim()) return void (err.value = 'Add a subject.');
  busy.value = true;
  try {
    const r = await chatApi.openCourseThread(to.value, subject.value.trim(), m);
    dialog.value = false;
    await ws.value?.refreshThreads();
    ws.value?.select(r.id);
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="page">
    <div class="mb-5">
      <h1 class="page-title mb-1">Messages</h1>
      <p class="page-sub">
        Ask the instructors of the courses you take. For your account, payments or the website,
        <button type="button" class="link" @click="support.show()">write to the support team</button>.
      </p>
    </div>
    <ChatWorkspace ref="ws" base-path="/messages" :load-threads="loadThreads" title="Conversations">
      <template #actions><v-btn v-if="courses.length" size="small" color="primary" @click="compose(null)">New message</v-btn></template>
    </ChatWorkspace>
    <v-dialog v-model="dialog" max-width="560">
      <v-card color="surface">
        <v-card-title class="pt-5 px-6 font-weight-bold">{{ locked ? 'Ask the instructor' : 'New message' }}</v-card-title>
        <div class="px-6 pt-1 pb-4 d-flex flex-column ga-4">
          <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
          <v-select v-if="!locked" v-model="to" label="Course" :items="courses.map((c) => ({ title: c.course.title, value: c.course.id }))" hide-details />
          <div v-if="target" class="to">
            <span class="text-body-2 text-muted">To</span>
            <span v-for="i in target.instructors" :key="i.id" class="who">
              <span class="av" aria-hidden="true"><img v-if="i.avatarUrl" :src="i.avatarUrl" alt="" referrerpolicy="no-referrer" /><template v-else>{{ initials(i.name) }}</template></span>
              {{ i.name }}
            </span>
            <span v-if="locked" class="text-body-2 text-muted course">{{ target.course.title }}</span>
          </div>
          <v-text-field v-model="subject" label="Subject" maxlength="150" hide-details />
        </div>
        <MessageComposer :loading="busy" placeholder="Describe your question" @send="start" />
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.link {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  font-weight: 500;
  color: var(--ot-accent-strong);
  cursor: pointer;
}
.link:hover {
  text-decoration: underline;
}
.to {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.who {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px 4px 4px;
  border: 1px solid var(--ot-border);
  border-radius: 999px;
  font-size: 14px;
  font-weight: 600;
}
.av {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  background: var(--ot-accent-tint);
  color: var(--ot-accent-strong);
}
.av img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.course {
  flex-basis: 100%;
}
</style>
