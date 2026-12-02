<script setup lang="ts">
// Strip at the top of every page while an instructor application is not approved yet (2026-12-02).
// Waiting: we are checking the documents and will email when approved. Turned down: fix and send again.
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const route = useRoute();
const status = computed(() => (auth.user?.role === 'INSTRUCTOR' ? auth.user.instructorStatus : null));
const onProfile = computed(() => route.name === 'instructor-profile');
</script>

<template>
  <div v-if="status === 'PENDING' || status === 'REJECTED'" class="review-strip" :class="status === 'PENDING' ? 'warning' : 'danger'" role="status">
    <div class="inner">
      <v-icon :icon="status === 'PENDING' ? 'mdi-clock-outline' : 'mdi-alert-circle-outline'" size="20" aria-hidden="true" />
      <p class="ma-0 flex-grow-1">
        <template v-if="status === 'PENDING'">
          <strong>Your instructor application is being reviewed.</strong>
          We are checking your profile and documents. We will email you at <strong>{{ auth.user?.email }}</strong> as soon as it is
          approved; then you can create courses.
        </template>
        <template v-else>
          <strong>Your instructor application needs changes.</strong>
          See the reason on your profile, update it, and send it again.
        </template>
        <router-link v-if="!onProfile" to="/instructor/profile" class="go">{{ status === 'PENDING' ? 'View application' : 'Fix application' }}</router-link>
      </p>
    </div>
  </div>
</template>

<style scoped>
.review-strip {
  border-bottom: 1px solid var(--ot-warning-border);
  background: var(--ot-warning-bg);
  color: var(--ot-text);
  font-size: 14px;
  line-height: 1.5;
}
.review-strip.danger {
  border-color: var(--ot-danger-border);
  background: var(--ot-danger-bg);
}
.inner {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 24px;
  max-width: 1280px;
  margin: 0 auto;
}
.warning .v-icon {
  color: var(--ot-warning);
}
.danger .v-icon {
  color: var(--ot-danger);
}
.inner .v-icon {
  flex-shrink: 0;
  margin-top: 1px;
}
.go {
  margin-left: 6px;
  font-weight: 600;
  color: var(--ot-accent-strong);
  white-space: nowrap;
}
@media (max-width: 600px) {
  .inner {
    padding: 10px 16px;
  }
}
</style>
