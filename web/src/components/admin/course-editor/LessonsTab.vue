<script setup lang="ts">
// Lessons: add, edit, delete, reorder, upload video. While a video is processing the page asks for its status
// every 15 s and shows Ready by itself (the api also checks in the background, so it can be closed).
// Reorder (2026-12-04): drag a lesson by its grip with a mouse or finger, or focus the grip and press the up / down
// arrow keys (useSortable).
// The list moves at once on screen; the new order is saved in the background, one save at a time so the last
// order wins. If a save fails the error shows and the list is reloaded from the server.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import DragGrip from '@/components/common/DragGrip.vue';
import { useSortable } from '@/composables/useSortable';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import StatusPill from '@/components/common/StatusPill.vue';
import VideoUpload from '@/components/admin/VideoUpload.vue';
import * as api from '@/api/admin/lessons';
import type { AdminCourse, AdminLesson } from '@/api/admin/courses';
import { errorMessage } from '@/api/client';
import { duration } from '@/utils/format';
import { showSaved } from '@/utils/saveSuccess';

const props = defineProps<{ course: AdminCourse }>();
const emit = defineEmits<{ changed: [] }>();
// free: a free preview lesson (2026-11-27): anyone can watch it, without an account.
const edit = ref<{ id: string | null; title: string; description: string; attachments: string; free: boolean } | null>(null);
const del = ref<AdminLesson | null>(null);
const busy = ref(false);
const err = ref('');

function openNew() {
  edit.value = { id: null, title: '', description: '', attachments: '', free: false };
}
function openEdit(l: AdminLesson) {
  edit.value = { id: l.id, title: l.title, description: l.description ?? '', attachments: l.attachmentUrls.join('\n'), free: l.isFreePreview };
}
async function save() {
  if (!edit.value || !edit.value.title.trim()) return;
  busy.value = true;
  err.value = '';
  try {
    const attachmentUrls = edit.value.attachments.split('\n').map((s) => s.trim()).filter(Boolean);
    const isFreePreview = edit.value.free;
    if (edit.value.id) await api.update(edit.value.id, { title: edit.value.title.trim(), description: edit.value.description || null, attachmentUrls, isFreePreview });
    else {
      const l = await api.create(props.course.id, { title: edit.value.title.trim(), description: edit.value.description || null });
      if (attachmentUrls.length || isFreePreview) await api.update(l.id, { attachmentUrls, isFreePreview });
    }
    edit.value = null;
    showSaved('Lesson saved');
    emit('changed');
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function remove() {
  if (!del.value) return;
  busy.value = true;
  try {
    await api.remove(del.value.id);
    del.value = null;
    emit('changed');
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
const list = ref<AdminLesson[]>([...props.course.lessons]);
let pending = 0;
let chain: Promise<unknown> = Promise.resolve();

function saveOrder() {
  const ids = list.value.map((l) => l.id);
  err.value = '';
  pending++;
  chain = chain
    .then(() => api.reorder(props.course.id, ids))
    .catch((e) => {
      err.value = errorMessage(e);
    })
    .finally(() => {
      // Last save done: let the editor reload the course quietly so other tabs see the same order.
      if (--pending === 0) emit('changed');
    });
}
const sort = useSortable(list, (l) => l.id, saveOrder);

// Take the server's list unless the user is in the middle of a drag or a save is on its way.
watch(
  () => props.course.lessons,
  (v) => {
    if (!sort.dragKey.value && !pending) list.value = [...v];
  },
);
async function checkStatus(l: AdminLesson) {
  await api.videoStatus(l.id).catch(() => undefined);
  emit('changed');
}
const processing = computed(() => list.value.filter((l) => l.bunnyVideoId && l.videoStatus === 'PROCESSING'));
let poll: ReturnType<typeof setTimeout> | undefined;
let gone = false;
async function pollStatus() {
  if (!document.hidden && processing.value.length) {
    const now = await Promise.all(processing.value.map((l) => api.videoStatus(l.id).catch(() => null)));
    if (!gone && now.some((r) => r?.status === 'READY' || r?.status === 'FAILED')) emit('changed');
  }
  if (!gone) poll = setTimeout(pollStatus, 15_000);
}
onMounted(pollStatus);
onBeforeUnmount(() => {
  gone = true;
  clearTimeout(poll);
});
const tone = (s: string) => (s === 'READY' ? 'success' : s === 'FAILED' ? 'danger' : 'warning');
const vLabel = (s: string) => (s === 'READY' ? 'Ready' : s === 'FAILED' ? 'Failed, re-upload' : 'Processing');
const h = (x: number) => (x >= 2160 ? '4K' : `${x}p`);
</script>

<template>
  <section aria-label="Lessons" class="d-flex flex-column ga-4">
    <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
    <div class="d-flex flex-wrap align-center justify-space-between ga-3">
      <p class="ma-0 text-body-2 text-muted">Learners watch lessons in this order. Each one needs 90% watched before the next one opens. Drag a lesson by its handle to move it.</p>
      <v-btn color="primary" @click="openNew">+ Add lesson</v-btn>
    </div>
    <p v-if="processing.length" class="ma-0 text-body-2 text-muted" role="status">Videos are being processed. They turn Ready by themselves, so you can leave this page.</p>
    <div v-if="!list.length" class="panel pa-10 text-center text-body-2 text-muted">No lessons yet. Add the first lesson, then upload its video.</div>
    <TransitionGroup v-else tag="ol" name="reorder" class="lessons" data-sort-list>
      <li v-for="(l, i) in list" :key="l.id" class="panel lesson" :class="{ 'is-dragging': sort.dragKey.value === l.id }" :data-sort-row="i">
        <DragGrip :name="l.title" :sort-key="l.id" @pointerdown="sort.onPointerDown($event, l)" @keydown="sort.onKeyDown($event, l)" />
        <span class="num">{{ i + 1 }}</span>
        <div class="info">
          <div class="font-weight-bold text-truncate">{{ l.title }}</div>
          <div class="text-caption text-muted d-flex flex-wrap ga-2 align-center">
            <template v-if="l.bunnyVideoId">
              <span v-if="l.sourceHeight">Source {{ h(l.sourceHeight) }}</span>
              <span v-for="r in l.renditions" :key="r.height" class="tag">{{ h(r.height) }}{{ r.ready ? '' : ' …' }}</span>
            </template>
            <span v-else>No video yet</span>
            <span v-if="l.isFreePreview" class="tag">Free preview</span>
            <span v-if="l.attachmentUrls.length">· {{ l.attachmentUrls.length }} {{ l.attachmentUrls.length === 1 ? 'attachment' : 'attachments' }}</span>
          </div>
        </div>
        <StatusPill v-if="l.bunnyVideoId" :label="vLabel(l.videoStatus)" :tone="tone(l.videoStatus)" />
        <span class="time mono">{{ l.bunnyVideoId && l.durationSec ? duration(l.durationSec) : '--:--' }}</span>
        <span class="acts">
          <VideoUpload :init="() => api.uploadInit(l.id)" :label="l.bunnyVideoId ? 'Replace video' : 'Upload video'" @uploaded="checkStatus(l)" />
          <button type="button" class="row-link" @click="openEdit(l)">Edit</button>
          <button type="button" class="row-link danger" @click="del = l">Remove</button>
        </span>
      </li>
    </TransitionGroup>
  </section>

  <v-dialog :model-value="!!edit" max-width="560" @update:model-value="edit = null">
    <v-card v-if="edit" color="surface" class="pa-2">
      <v-card-title>{{ edit.id ? 'Edit lesson' : 'New lesson' }}</v-card-title>
      <v-card-text>
        <v-text-field v-model="edit.title" label="Title" maxlength="150" class="mb-2" />
        <v-textarea v-model="edit.description" label="Description (optional)" rows="3" auto-grow class="mb-2" />
        <v-textarea v-model="edit.attachments" label="Attachment links, one per line (optional)" rows="2" auto-grow />
        <v-checkbox v-model="edit.free" hide-details density="comfortable" color="primary">
          <template #label>
            <span>
              <span class="d-block">Free preview</span>
              <span class="d-block text-caption text-muted">Anyone can watch this lesson, without an account or buying the course.</span>
            </span>
          </template>
        </v-checkbox>
      </v-card-text>
      <v-card-actions><v-spacer /><v-btn variant="text" @click="edit = null">Cancel</v-btn><v-btn color="primary" variant="flat" :loading="busy" @click="save">Save</v-btn></v-card-actions>
    </v-card>
  </v-dialog>
  <ConfirmDialog :model-value="!!del" title="Delete this lesson?" danger confirm-label="Delete" :loading="busy" @update:model-value="del = null" @confirm="remove">
    "{{ del?.title }}" and its learner progress will be removed. The video is deleted from the host.
  </ConfirmDialog>
</template>

<style scoped>
.lessons {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.lesson {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
}
.num {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: var(--ot-radius-control);
  background: var(--ot-accent-tint);
  color: var(--ot-accent-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 700;
}
.info {
  flex: 1 1 220px;
  min-width: 0;
}
.time {
  font-size: 13px;
  color: var(--ot-muted);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
</style>
