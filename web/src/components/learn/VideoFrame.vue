<script setup lang="ts">
// Control bar around a <video> (put the video in the slot, without "controls"). The browser's own 3-dot menu cannot
// hold extra items, so this one has quality, speed and picture in picture, also in full screen.
// The page keeps the video ref and useHls; seeking only sets currentTime, so the "no skipping ahead" rule still works.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps<{ video: HTMLVideoElement | null; levels: number[]; current: number | 'auto' }>();
const emit = defineEmits<{ select: [number | 'auto'] }>();

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const root = ref<HTMLElement | null>(null);
const menuBtn = ref<HTMLButtonElement | null>(null);
const menuBox = ref<HTMLElement | null>(null);
const playing = ref(false);
const waiting = ref(false);
const time = ref(0);
const total = ref(0);
const dragging = ref(false);
const volume = ref(1);
const muted = ref(false);
const speed = ref(1);
const full = ref(false);
const awake = ref(true);
const menu = ref<'' | 'main' | 'quality' | 'speed'>('');
const canPip = typeof document !== 'undefined' && document.pictureInPictureEnabled;

const heightLabel = (h: number) => (h >= 2160 ? '4K' : `${h}p`);
const qualityLabel = computed(() => (props.current === 'auto' ? 'Auto' : heightLabel(props.current)));
const speedLabel = (s: number) => (s === 1 ? 'Normal' : `${s}x`);
const showBar = computed(() => awake.value || !playing.value || !!menu.value || dragging.value);
const clock = (s: number) => {
  const n = Math.max(0, Math.floor(s || 0));
  const two = (x: number) => String(x).padStart(2, '0');
  return n >= 3600 ? `${Math.floor(n / 3600)}:${two(Math.floor((n % 3600) / 60))}:${two(n % 60)}` : `${Math.floor(n / 60)}:${two(n % 60)}`;
};

// ---- State of the video ----
const EVENTS = ['play', 'pause', 'ended', 'playing', 'waiting', 'timeupdate', 'seeked', 'durationchange', 'emptied', 'volumechange', 'ratechange'];
function sync(e?: Event) {
  const v = props.video;
  if (!v) return;
  playing.value = !v.paused && !v.ended;
  if (e?.type === 'waiting') waiting.value = true;
  else if (e?.type === 'playing' || e?.type === 'seeked' || e?.type === 'timeupdate' || !playing.value) waiting.value = false;
  if (!dragging.value) time.value = v.currentTime;
  total.value = Number.isFinite(v.duration) ? v.duration : 0;
  volume.value = v.volume;
  muted.value = v.muted || v.volume === 0;
  speed.value = v.playbackRate;
}
watch(
  () => props.video,
  (v, old) => {
    EVENTS.forEach((n) => old?.removeEventListener(n, sync));
    EVENTS.forEach((n) => v?.addEventListener(n, sync));
    sync();
  },
  { immediate: true },
);

// ---- Actions ----
function toggle() {
  const v = props.video;
  if (!v) return;
  if (v.paused || v.ended) void v.play().catch(() => undefined);
  else v.pause();
}
function seek(to: number) {
  const v = props.video;
  if (v && total.value) v.currentTime = Math.min(total.value, Math.max(0, to));
}
function drag(e: Event) {
  dragging.value = true;
  time.value = Number((e.target as HTMLInputElement).value);
}
function drop(e: Event) {
  dragging.value = false;
  seek(Number((e.target as HTMLInputElement).value));
}
function setVolume(x: number) {
  const v = props.video;
  if (!v) return;
  v.volume = Math.min(1, Math.max(0, x));
  v.muted = x <= 0;
}
function toggleMute() {
  const v = props.video;
  if (!v) return;
  if (muted.value && v.volume === 0) v.volume = 1;
  v.muted = !muted.value;
}
function toggleFull() {
  if (document.fullscreenElement) return void document.exitFullscreen();
  if (root.value?.requestFullscreen) return void root.value.requestFullscreen().catch(() => undefined);
  // iPhone: only the video itself can fill the screen, with Apple's own controls.
  (props.video as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.();
}
const onFull = () => (full.value = !!document.fullscreenElement && document.fullscreenElement === root.value);
function pip() {
  closeMenu();
  if (document.pictureInPictureElement) void document.exitPictureInPicture();
  else void props.video?.requestPictureInPicture().catch(() => undefined);
}

// ---- Menu ----
async function openMenu(page: 'main' | 'quality' | 'speed') {
  menu.value = page;
  await nextTick();
  (menuBox.value?.querySelector<HTMLElement>('[aria-checked="true"]') ?? menuBox.value?.querySelector<HTMLElement>('button:not(:disabled)'))?.focus();
}
function closeMenu() {
  if (!menu.value) return;
  menu.value = '';
  menuBtn.value?.focus();
}
function pickQuality(q: number | 'auto') {
  emit('select', q);
  closeMenu();
}
function pickSpeed(s: number) {
  const v = props.video;
  if (v) {
    v.defaultPlaybackRate = s; // keeps the speed for the next lesson
    v.playbackRate = s;
  }
  closeMenu();
}
function menuKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault();
    closeMenu();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const items = [...(menuBox.value?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  }
}
function outside(e: Event) {
  if (menu.value && !menuBox.value?.contains(e.target as Node) && !menuBtn.value?.contains(e.target as Node)) menu.value = '';
}

// ---- Showing and hiding the bar ----
let timer: ReturnType<typeof setTimeout> | undefined;
function wake() {
  awake.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => (awake.value = false), 2800);
}
function onSurface(e: MouseEvent) {
  if (menu.value) return void (menu.value = '');
  // Touch: the first tap shows the controls, the next one plays or pauses.
  if ((e as PointerEvent).pointerType === 'touch' && !showBar.value) return wake();
  wake();
  toggle();
}
function onKey(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey || menu.value) return;
  wake();
  const tag = (e.target as HTMLElement).tagName;
  const k = e.key.toLowerCase();
  if (k === ' ' && tag === 'BUTTON') return; // the focused button does its own thing
  if (tag === 'INPUT' && k.startsWith('arrow')) return; // the slider moves itself
  const act: Record<string, () => void> = {
    ' ': toggle,
    k: toggle,
    arrowleft: () => seek(time.value - 5),
    arrowright: () => seek(time.value + 5),
    arrowup: () => setVolume(volume.value + 0.1),
    arrowdown: () => setVolume(volume.value - 0.1),
    m: toggleMute,
    f: toggleFull,
  };
  if (!act[k]) return;
  e.preventDefault();
  act[k]();
}

onMounted(() => {
  document.addEventListener('fullscreenchange', onFull);
  document.addEventListener('pointerdown', outside);
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  EVENTS.forEach((n) => props.video?.removeEventListener(n, sync));
  document.removeEventListener('fullscreenchange', onFull);
  document.removeEventListener('pointerdown', outside);
});
</script>

<template>
  <div ref="root" class="vf" :class="{ idle: !showBar }" tabindex="0" role="group" aria-label="Video player" @pointermove="wake" @focusin="wake" @keydown="onKey" @contextmenu.prevent>
    <div class="surface" @click="onSurface" @dblclick="toggleFull"><slot /></div>
    <v-progress-circular v-if="waiting && playing" class="center spin" indeterminate size="48" width="4" aria-label="Loading" />
    <button v-else-if="!playing" type="button" class="center big" aria-label="Play" @click="toggle"><v-icon icon="mdi-play" size="36" /></button>

    <div class="bar">
      <input
        class="seek"
        type="range"
        min="0"
        :max="total || 1"
        step="1"
        :value="time"
        :style="{ '--p': `${total ? (time / total) * 100 : 0}%` }"
        aria-label="Position in the video"
        :aria-valuetext="`${clock(time)} of ${clock(total)}`"
        @input="drag"
        @change="drop"
      />
      <div class="btns">
        <button type="button" :aria-label="playing ? 'Pause' : 'Play'" @click="toggle"><v-icon :icon="playing ? 'mdi-pause' : 'mdi-play'" size="24" /></button>
        <button type="button" :aria-label="muted ? 'Turn sound on' : 'Mute'" @click="toggleMute"><v-icon :icon="muted ? 'mdi-volume-off' : 'mdi-volume-high'" size="22" /></button>
        <input class="vol" type="range" min="0" max="1" step="0.05" :value="muted ? 0 : volume" :style="{ '--p': `${muted ? 0 : volume * 100}%` }" aria-label="Volume" @input="setVolume(Number(($event.target as HTMLInputElement).value))" />
        <span class="clock">{{ clock(time) }} / {{ clock(total) }}</span>
        <span class="gap" />
        <button type="button" :aria-label="full ? 'Exit full screen' : 'Full screen'" @click="toggleFull"><v-icon :icon="full ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'" size="24" /></button>
        <button ref="menuBtn" type="button" aria-label="Video settings" aria-haspopup="menu" :aria-expanded="!!menu" @click="menu ? closeMenu() : openMenu('main')"><v-icon icon="mdi-dots-vertical" size="24" /></button>
      </div>
    </div>

    <div v-if="menu" ref="menuBox" class="menu" role="menu" aria-label="Video settings" @keydown.stop="menuKey">
      <template v-if="menu === 'main'">
        <button type="button" role="menuitem" :disabled="!levels.length" @click="openMenu('quality')">
          <v-icon icon="mdi-cog-outline" size="20" /><span class="name">Quality</span><span class="val">{{ qualityLabel }}</span><v-icon icon="mdi-chevron-right" size="20" />
        </button>
        <button type="button" role="menuitem" @click="openMenu('speed')">
          <v-icon icon="mdi-speedometer" size="20" /><span class="name">Speed</span><span class="val">{{ speedLabel(speed) }}</span><v-icon icon="mdi-chevron-right" size="20" />
        </button>
        <button v-if="canPip" type="button" role="menuitem" @click="pip"><v-icon icon="mdi-picture-in-picture-bottom-right" size="20" /><span class="name">Picture in picture</span></button>
      </template>
      <template v-else>
        <button type="button" role="menuitem" class="back" @click="openMenu('main')"><v-icon icon="mdi-chevron-left" size="20" /><span class="name">{{ menu === 'quality' ? 'Quality' : 'Speed' }}</span></button>
        <template v-if="menu === 'quality'">
          <button v-for="q in ['auto' as const, ...levels]" :key="q" type="button" role="menuitemradio" :aria-checked="current === q" @click="pickQuality(q)">
            <v-icon icon="mdi-check" size="20" :class="{ none: current !== q }" /><span class="name">{{ q === 'auto' ? 'Auto' : heightLabel(q) }}</span>
          </button>
        </template>
        <template v-else>
          <button v-for="s in SPEEDS" :key="s" type="button" role="menuitemradio" :aria-checked="speed === s" @click="pickSpeed(s)">
            <v-icon icon="mdi-check" size="20" :class="{ none: speed !== s }" /><span class="name">{{ speedLabel(s) }}</span>
          </button>
        </template>
      </template>
    </div>
  </div>
</template>

<style scoped>
.vf {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--ot-video-bg);
  color: #fff;
}
.vf.idle {
  cursor: none;
}
.vf:focus-visible {
  outline: 3px solid var(--ot-accent);
  outline-offset: -3px;
}
.surface {
  position: absolute;
  inset: 0;
}
.surface :slotted(video) {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.center {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}
.spin {
  pointer-events: none;
}
.big {
  width: 68px;
  height: 68px;
  border-radius: 50%;
  background: rgb(0 0 0 / 60%);
}
.bar {
  position: absolute;
  inset: auto 0 0;
  padding: 28px 12px 6px;
  background: linear-gradient(transparent, rgb(0 0 0 / 75%));
  transition: opacity var(--ot-transition);
}
.idle .bar {
  opacity: 0;
  pointer-events: none;
}
.btns {
  display: flex;
  align-items: center;
}
button {
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.btns button {
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 50%;
}
.btns button:hover,
.btns button[aria-expanded='true'] {
  background: rgb(255 255 255 / 16%);
}
button:focus-visible,
input:focus-visible {
  outline: 2px solid #fff;
  outline-offset: -2px;
}
.clock {
  margin-left: 8px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.gap {
  flex: 1;
}
input[type='range'] {
  appearance: none;
  height: 20px;
  margin: 0;
  background: transparent;
  cursor: pointer;
}
.seek {
  display: block;
  width: 100%;
}
.vol {
  width: 72px;
}
input::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(90deg, #fff var(--p), rgb(255 255 255 / 35%) var(--p));
}
input::-moz-range-track {
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(90deg, #fff var(--p), rgb(255 255 255 / 35%) var(--p));
}
input::-webkit-slider-thumb {
  appearance: none;
  width: 14px;
  height: 14px;
  margin-top: -5px;
  border-radius: 50%;
  background: #fff;
}
input::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: 0;
  border-radius: 50%;
  background: #fff;
}
.menu {
  position: absolute;
  right: 12px;
  bottom: 78px;
  width: 240px;
  max-width: calc(100% - 24px);
  max-height: calc(100% - 90px);
  overflow-y: auto;
  padding: 6px 0;
  border-radius: var(--ot-radius-card);
  background: rgb(20 24 31 / 95%);
  font-size: 14px;
}
.menu button {
  width: 100%;
  min-height: 40px;
  padding: 0 12px;
  gap: 10px;
}
.menu button:hover:not(:disabled),
.menu button:focus-visible {
  background: rgb(255 255 255 / 14%);
}
.menu button:disabled {
  cursor: default;
  opacity: 0.6;
}
.menu .name {
  flex: 1;
  text-align: left;
}
.menu .val {
  color: rgb(255 255 255 / 75%);
}
.menu .back {
  border-bottom: 1px solid rgb(255 255 255 / 18%);
  font-weight: 600;
}
.none {
  visibility: hidden;
}
@media (max-width: 600px) {
  /* Phones use their own volume keys. */
  .vol {
    display: none;
  }
  .bar {
    padding: 20px 6px 2px;
  }
  .menu {
    /* Small picture: the menu may cover the bar. */
    inset: auto 6px 6px auto;
    max-height: calc(100% - 12px);
  }
}
</style>
