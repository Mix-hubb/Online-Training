<script setup lang="ts">
// Everything inside a course, for the admin who reviews it (2026-12-03): the introduction video, every lesson
// video with its description and attachments, and the whole final test with the right answers.
// Nothing is locked, the player can be moved freely, and no progress is saved.
import { computed, nextTick, onMounted, ref } from 'vue';
import VideoFrame from '@/components/learn/VideoFrame.vue';
import { useHls } from '@/composables/useHls';
import * as api from '@/api/admin/courses';
import { errorMessage } from '@/api/client';
import { play as playLesson } from '@/api/learning';
import { duration } from '@/utils/format';

const props = defineProps<{ course: api.AdminCourse }>();
interface Item {
  key: string;
  title: string;
  meta: string;
  lesson: api.AdminLesson | null;
  hasVideo: boolean;
}
const items = computed<Item[]>(() => [
  ...(props.course.introVideoId ? [{ key: 'intro', title: 'Introduction video', meta: 'Shown on the course page', lesson: null, hasVideo: true }] : []),
  ...props.course.lessons.map((l) => ({
    key: l.id,
    title: `${l.order}. ${l.title}`,
    meta: !l.bunnyVideoId ? 'No video' : l.videoStatus === 'READY' ? duration(l.durationSec) : l.videoStatus === 'FAILED' ? 'Video failed' : 'Still processing',
    lesson: l,
    hasVideo: !!l.bunnyVideoId,
  })),
]);
const key = ref('');
const cur = computed(() => items.value.find((i) => i.key === key.value) ?? null);
const opened = ref(new Set<string>());
const video = ref<HTMLVideoElement | null>(null);
const { load, levels, current, setQuality, error, destroy } = useHls(video);
const err = ref('');
const links = computed(() => (cur.value?.lesson?.attachmentUrls ?? []).map((u) => ({ u, ok: /^https?:/i.test(u) })));
const questions = computed(() => props.course.quiz?.questions ?? []);

async function open(i: Item, autoplay = true) {
  key.value = i.key;
  err.value = '';
  error.value = null;
  destroy();
  video.value?.removeAttribute('src');
  video.value?.load();
  if (!i.hasVideo) {
    opened.value.add(i.key);
    return;
  }
  try {
    const r = i.lesson ? await playLesson(i.lesson.id) : await api.introVideo(props.course.id);
    if (key.value !== i.key) return; // another one was picked meanwhile
    await nextTick();
    await load(r.url, 0, 'qualities' in r ? (r.qualities as number[]) : [], autoplay);
    opened.value.add(i.key);
  } catch (e) {
    if (key.value === i.key) err.value = errorMessage(e);
  }
}
onMounted(() => items.value[0] && open(items.value[0], false));
</script>

<template>
  <div class="page d-flex flex-column ga-6">
    <div v-if="!items.length" class="panel pa-8 text-center text-muted">This course has no videos or lessons yet.</div>
    <div v-else class="cols">
      <section class="stage" aria-label="Selected content">
        <div v-show="cur?.hasVideo" class="frame">
          <VideoFrame :video="video" :levels="levels" :current="current" @select="setQuality"><video ref="video" playsinline :aria-label="cur?.title" /></VideoFrame>
        </div>
        <div v-if="!cur?.hasVideo" class="panel pa-8 text-center text-muted">This lesson has no video.</div>
        <div v-if="err || error" class="callout danger" role="alert">
          {{ err || error }}
          <template v-if="cur?.lesson && cur.lesson.videoStatus !== 'READY'"> The video is not ready yet. Try again when it has finished processing.</template>
        </div>
        <div class="panel pa-5 d-flex flex-column ga-3">
          <div class="d-flex flex-wrap justify-space-between align-center ga-3">
            <h2 class="h2">{{ cur?.title }}</h2>
          </div>
          <p v-if="cur?.lesson" class="desc ma-0">{{ cur.lesson.description || 'No description.' }}</p>
          <ul v-if="links.length" class="files" aria-label="Attachments">
            <li v-for="l in links" :key="l.u">
              <v-icon icon="mdi-paperclip" size="16" aria-hidden="true" />
              <a v-if="l.ok" :href="l.u" target="_blank" rel="noopener noreferrer">{{ l.u }}</a>
              <span v-else>{{ l.u }} (not a web link, learners do not see it)</span>
            </li>
          </ul>
        </div>
      </section>
      <nav class="panel list" aria-label="Course content">
        <div class="lhead">
          <strong>Content</strong><span class="text-body-2 text-muted">{{ opened.size }} of {{ items.length }} opened</span>
        </div>
        <button v-for="i in items" :key="i.key" type="button" class="row" :class="{ on: i.key === key }" :aria-current="i.key === key ? 'true' : undefined" @click="open(i)">
          <v-icon :icon="opened.has(i.key) ? 'mdi-check-circle' : 'mdi-play-circle-outline'" size="20" :class="opened.has(i.key) ? 'seen' : 'text-muted'" aria-hidden="true" />
          <span class="rtext">
            <span class="rtitle">{{ i.title }}</span>
            <span class="text-body-2 text-muted">{{ i.meta }}<template v-if="i.lesson?.isFreePreview"> · Free preview</template></span>
          </span>
        </button>
      </nav>
    </div>

    <section class="panel pa-6 d-flex flex-column ga-5" aria-labelledby="rv-test">
      <div>
        <h2 id="rv-test" class="h2">Final test</h2>
        <p v-if="course.quiz && questions.length" class="text-body-2 text-muted ma-0 mt-1">
          {{ questions.length }} {{ questions.length === 1 ? 'question' : 'questions' }} · pass at {{ course.quiz.passPercent }}% ·
          {{ course.quiz.timeLimitMin ? `${course.quiz.timeLimitMin} minutes` : 'no time limit' }} · {{ course.quiz.maxAttempts }} {{ course.quiz.maxAttempts === 1 ? 'attempt' : 'attempts' }}
        </p>
        <p v-else class="text-body-2 text-muted ma-0 mt-1">This course has no final test.</p>
      </div>
      <ol v-if="questions.length" class="qs">
        <li v-for="(q, n) in questions" :key="q.id">
          <div class="d-flex justify-space-between ga-4">
            <span class="qtext">{{ n + 1 }}. {{ q.text }}</span>
            <span class="text-body-2 text-muted flex-shrink-0">{{ q.points }} {{ q.points === 1 ? 'point' : 'points' }}</span>
          </div>
          <p v-if="q.type === 'ESSAY'" class="text-body-2 text-muted ma-0">Written answer, marked by the instructor.</p>
          <ul v-else class="opts">
            <li v-for="o in q.options" :key="o.id" :class="{ right: o.isCorrect }">
              <v-icon :icon="o.isCorrect ? 'mdi-check-circle' : 'mdi-circle-outline'" size="18" aria-hidden="true" />
              <span>{{ o.text }}<strong v-if="o.isCorrect"> (correct)</strong></span>
            </li>
          </ul>
        </li>
      </ol>
    </section>
  </div>
</template>

<style scoped>
.cols {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 20px;
  align-items: start;
}
.stage {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.frame {
  aspect-ratio: 16 / 9;
  background: #000;
  border-radius: var(--ot-radius-control);
  overflow: hidden;
}
.h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.desc,
.qtext {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.qtext {
  font-weight: 600;
}
.files,
.qs,
.opts {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.files li,
.opts li {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  font-size: 14px;
  overflow-wrap: anywhere;
  min-width: 0;
}
.qs {
  gap: 24px;
}
.qs > li {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.opts li.right,
.seen {
  color: var(--ot-success);
}
.list {
  overflow: hidden auto;
  max-height: 640px;
}
.lhead {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 16px;
  border-bottom: 1px solid var(--ot-border);
}
.row {
  width: 100%;
  display: flex;
  gap: 12px;
  align-items: flex-start;
  text-align: left;
  padding: 12px 16px 12px 13px;
  border: 0;
  border-left: 3px solid transparent;
  border-bottom: 1px solid var(--ot-border);
  background: transparent;
  color: var(--ot-text);
  cursor: pointer;
}
.row.on {
  border-left-color: var(--ot-accent);
  background: var(--ot-info-bg);
}
.row:focus-visible {
  outline: 2px solid var(--ot-accent);
  outline-offset: -2px;
}
.rtext {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.rtitle {
  font-weight: 600;
  overflow-wrap: anywhere;
}
@media (max-width: 960px) {
  .cols {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
