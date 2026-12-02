<script setup lang="ts">
// Public layout: AppHeader + page + AppFooter.
import AppHeader from '@/components/common/AppHeader.vue';
import AppFooter from '@/components/common/AppFooter.vue';
import InstructorReviewBanner from '@/components/common/InstructorReviewBanner.vue';
</script>

<template>
  <AppHeader />
  <v-main>
    <InstructorReviewBanner />
    <slot />
  </v-main>
  <AppFooter />
</template>
