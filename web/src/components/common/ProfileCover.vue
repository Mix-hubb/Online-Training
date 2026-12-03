<script setup lang="ts">
// The drawn cover behind a profile photo (learner Profile and the public instructor page).
// The photo after it pulls itself up over the edge. The slot sits in the top right corner.
</script>

<template>
  <div class="profile-cover">
    <svg viewBox="0 0 1120 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path class="w1" d="M0 70C150 10 290 20 420 80s270 80 400 20 220-70 300-40v160H0Z" />
      <path class="w2" d="M0 150c130-60 250-50 380-5s260 40 390-15 250-50 350-10v100H0Z" />
      <path class="w3" d="M0 205c160-40 300-35 450-10s290 10 420-20 180-20 250 0v45H0Z" />
      <circle class="w4" cx="965" cy="20" r="92" />
    </svg>
    <div v-if="$slots.default" class="corner"><slot /></div>
  </div>
</template>

<style scoped>
.profile-cover {
  position: relative;
  align-self: stretch;
  height: 220px;
  background: linear-gradient(120deg, var(--ot-navy) 0%, var(--ot-accent-strong) 60%, var(--ot-accent) 100%);
}
svg {
  display: block;
  width: 100%;
  height: 100%;
}
.w1 {
  fill: var(--ot-accent);
  opacity: 0.45;
}
.w2 {
  fill: var(--ot-topic-2-fg);
  opacity: 0.5;
}
.w3 {
  fill: var(--ot-navy);
  opacity: 0.55;
}
.w4 {
  fill: var(--ot-hl);
  opacity: 0.8;
}
.corner {
  position: absolute;
  top: 16px;
  right: 16px;
}
@media (max-width: 600px) {
  .profile-cover {
    height: 160px;
  }
}
</style>
