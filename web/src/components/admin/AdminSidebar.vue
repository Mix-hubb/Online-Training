<script setup lang="ts">
// Admin sidebar: shared StaffSidebar with the admin menu and queue counts (courses to approve, support, payment slips).
// Grading is done by instructors only (admin grading page removed 2026-12-01).
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import StaffSidebar from '@/components/common/StaffSidebar.vue';
import * as dashApi from '@/api/admin/dashboard';

const open = defineModel<boolean | null>({ default: null });
const route = useRoute();
const counts = ref({ courses: 0, support: 0, slips: 0, reviews: 0 });

const items = computed(() => [
  { to: '/admin', title: 'Dashboard', exact: true },
  { to: '/admin/courses', title: 'Courses', count: counts.value.courses },
  { to: '/admin/support', title: 'Support inbox', count: counts.value.support },
  { to: '/admin/payments/review', title: 'Payment slips', count: counts.value.slips },
  { to: '/admin/transactions', title: 'Payment transactions' },
  { to: '/admin/instructors', title: 'Instructors' },
  { to: '/admin/partners', title: 'Partners' },
  { to: '/admin/revenue', title: 'Revenue share' },
  { to: '/admin/landing', title: 'Landing page' },
  { to: '/admin/reviews', title: 'Reviews', count: counts.value.reviews },
  { to: '/admin/taxonomy', title: 'Categories and tags' },
  { to: '/admin/users', title: 'Users' },
  { to: '/admin/certificate', title: 'Certificate template' },
  { to: '/admin/settings', title: 'Settings' },
  { to: '/admin/audit', title: 'Audit log' },
  { to: '/admin/system', title: 'System status' },
]);

async function loadCounts() {
  try {
    const d = await dashApi.dashboard();
    counts.value = { courses: d.coursesWaiting, support: d.openSupport, slips: d.slipsWaiting, reviews: d.reviewsWaiting };
  } catch {
    /* badges are optional */
  }
}
onMounted(loadCounts);
// Course approvals, learner reviews, slips and support change the counts: refresh after leaving those pages.
watch(
  () => route.path,
  (_to, from) => {
    if (from && /\/admin\/(payments|support|courses|reviews)/.test(from)) void loadCounts();
  },
);
</script>

<template>
  <StaffSidebar v-model="open" area="Admin" nav-label="Admin" :items="items" />
</template>
