<script setup lang="ts">
// Plays the course's introduction video inside the course editor (2026-12-09), so the instructor or admin can see
// which clip is uploaded. Uses the same signed URL as the admin course review. Right after an upload the provider is
// still processing, so playback fails for a few minutes: then it says so and offers to try again.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import VideoFrame from '@/components/learn/VideoFrame.vue';
import { useHls } from '@/composables/useHls';
import * as api from '@/api/admin/courses';
import { errorMessage } from '@/api/client';

// uploads: how many uploads were made in this editor session; each one reloads the player.
const props = defineProps<{ courseId: string; uploads: number }>();
const video = ref<HTMLVideoElement | null>(null);
const { load, levels, current, setQuality, error, destroy } = useHls(video);
const busy = ref(false);
const failed = ref('');

async function start() {
  busy.value = true;
  failed.value = '';
  destroy();
  try {
    const { url } = await api.introVideo(props.courseId);
    await load(url, 0, [], false);
  } catch (e) {
    failed.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(start);
onBeforeUnmount(destroy);
watch(() => props.uploads, start);
</script>

<template>
  <div class="d-flex flex-column ga-2">
    <div v-show="!failed && !error" class="frame">
      <VideoFrame :video="video" :levels="levels" :current="current" @select="setQuality"><video ref="video" playsinline aria-label="Course introduction video" /></VideoFrame>
    </div>
    <div v-if="failed || error" class="wait" role="status">
      <v-icon icon="mdi-progress-clock" size="36" aria-hidden="true" />
      <span class="text-body-2 font-weight-medium">{{ uploads ? 'Video uploaded, still processing' : 'The video cannot play yet' }}</span>
      <span class="text-caption">Processing takes a few minutes after the upload finishes. Try again shortly.</span>
      <v-btn size="small" variant="outlined" prepend-icon="mdi-refresh" :loading="busy" class="mt-1" @click="start">Try again</v-btn>
    </div>
  </div>
</template>

<style scoped>
.frame {
  aspect-ratio: 16 / 9;
  border-radius: var(--ot-radius-control);
  overflow: hidden;
  background: #000;
}
.wait {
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
.wait .text-body-2 {
  color: var(--ot-text);
}
</style>
