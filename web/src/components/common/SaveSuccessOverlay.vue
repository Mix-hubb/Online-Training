<script setup lang="ts">
// Save confirmation in the middle of the screen: the ring and the check draw in, the circle fills from the
// bottom like a charging battery (the check turns white as the fill passes it), then it pops once and fades.
// It never blocks clicks. With reduced motion it still draws and fills, but does not scale (no pop).
import { onBeforeUnmount, watch } from 'vue';
import { hideSaved, saveSuccess } from '@/utils/saveSuccess';

const DURATION_MS = 1900;
let timer: ReturnType<typeof setTimeout> | undefined;

watch(saveSuccess, (v) => {
  clearTimeout(timer);
  if (v) timer = setTimeout(hideSaved, v.detail ? DURATION_MS + 1200 : DURATION_MS);
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  hideSaved();
});
</script>

<template>
  <div class="ss-layer" role="status" aria-live="polite">
    <div v-if="saveSuccess" :key="saveSuccess.at" class="ss-card" :class="{ long: !!saveSuccess.detail }">
      <svg class="ss-icon" viewBox="0 0 120 120" aria-hidden="true">
        <defs>
          <clipPath id="ss-circle"><circle cx="60" cy="60" r="50" /></clipPath>
          <clipPath id="ss-fill"><rect class="ss-fill-rect" x="0" y="0" width="120" height="120" /></clipPath>
        </defs>
        <circle class="ss-track" cx="60" cy="60" r="50" />
        <g clip-path="url(#ss-circle)">
          <rect class="ss-fill ss-fill-rect" x="0" y="0" width="120" height="120" />
        </g>
        <circle class="ss-ring" cx="60" cy="60" r="50" pathLength="1" />
        <path class="ss-check" d="M37 62 L53 77 L84 45" pathLength="1" />
        <g clip-path="url(#ss-fill)">
          <path class="ss-check ss-check-on" d="M37 62 L53 77 L84 45" pathLength="1" />
        </g>
      </svg>
      <span class="ss-text">{{ saveSuccess.text }}</span>
      <span v-if="saveSuccess.detail" class="ss-detail">{{ saveSuccess.detail }}</span>
    </div>
  </div>
</template>

<style scoped>
.ss-layer {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: grid;
  place-items: center;
  pointer-events: none;
}
.ss-card {
  --ok: rgb(var(--v-theme-success));
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  min-width: 168px;
  max-width: min(360px, calc(100vw - 48px));
  padding: 24px 28px 20px;
  border-radius: 20px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 18px 48px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.08);
  text-align: center;
  animation: ss-card 1900ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
}
.ss-card.long {
  animation-duration: 3100ms;
}
.ss-icon {
  width: 88px;
  height: 88px;
  overflow: visible;
  animation: ss-pop 1900ms ease both;
}
.ss-track {
  fill: none;
  stroke: rgba(var(--v-theme-success), 0.14);
  stroke-width: 6;
}
.ss-ring {
  fill: none;
  stroke: var(--ok);
  stroke-width: 6;
  stroke-linecap: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  transform: rotate(-90deg);
  transform-origin: 60px 60px;
  animation: ss-draw 420ms 60ms cubic-bezier(0.65, 0, 0.35, 1) forwards;
}
.ss-check {
  fill: none;
  stroke: var(--ok);
  stroke-width: 8;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: ss-draw 360ms 380ms cubic-bezier(0.65, 0, 0.35, 1) forwards;
}
.ss-check-on {
  stroke: #fff;
}
/* The fill rises from the bottom of the circle; the white check is clipped to the same rising edge. */
.ss-fill-rect {
  transform-box: view-box;
  transform-origin: 50% 100%;
  transform: scaleY(0);
  animation: ss-charge 520ms 720ms cubic-bezier(0.45, 0, 0.25, 1) forwards;
}
.ss-fill {
  fill: var(--ok);
}
.ss-text {
  font-size: 1.05rem;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}
.ss-detail {
  font-size: 0.85rem;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

@keyframes ss-draw {
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes ss-charge {
  to {
    transform: scaleY(1);
  }
}
/* Pop right after the fill completes (about 65% of 1.9s), then settle. */
@keyframes ss-pop {
  0%, 64% { transform: scale(1); }
  72% { transform: scale(1.18); }
  80% { transform: scale(0.96); }
  86%, 100% { transform: scale(1); }
}
@keyframes ss-card {
  0% { opacity: 0; transform: scale(0.86); }
  10% { opacity: 1; transform: scale(1); }
  84% { opacity: 1; transform: scale(1); }
  100% { opacity: 0; transform: scale(0.92); }
}

/* Reduced motion: keep the line drawing and the fill (nothing moves across the screen), drop the scaling. */
@media (prefers-reduced-motion: reduce) {
  .ss-icon {
    animation: none;
  }
  .ss-card {
    animation-name: ss-fade;
  }
  @keyframes ss-fade {
    0%, 100% { opacity: 0; }
    8%, 84% { opacity: 1; }
  }
}
</style>
