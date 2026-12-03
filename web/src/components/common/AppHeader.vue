<script setup lang="ts">
// Header: logo, Courses, My learning, Messages, bell, account menu; logged out: Log in + Sign up.
// The way to the admin / instructor / partner area is in the account menu only (2026-11-24).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useDisplay } from 'vuetify';
import AccountMenu from './AccountMenu.vue';
import BrandMark from './BrandMark.vue';
import NotificationBell from './NotificationBell.vue';
import { useAuthStore } from '@/stores/auth';
import { smoothScrollTo } from '@/utils/smoothScroll';

const auth = useAuthStore();
const { mdAndUp } = useDisplay();
const drawer = ref(false);
const route = useRoute();
const router = useRouter();

// "Instructors" glides down to the cards on the home page, like "Browse courses" does.
function toInstructors() {
  drawer.value = false;
  // From another page, the home page scrolls there itself once its content has loaded.
  if (route.path !== '/') return void router.push({ path: '/', hash: '#instructors' });
  const el = document.getElementById('instructors');
  if (!el) return;
  el.focus({ preventScroll: true });
  void smoothScrollTo(el.getBoundingClientRect().top + window.scrollY - 88);
}
// "Courses" always goes to the top of the home page, also when the page is already open and scrolled down.
function toCourses() {
  drawer.value = false;
  if (route.path === '/') void smoothScrollTo(0);
  void router.push({ path: '/', state: { keepScroll: route.path === '/' } });
}

// The blue line follows the reader: on the home page it moves from Courses to Instructors with the scroll.
const atInstructors = ref(false);
let frame = 0;
let grow: ResizeObserver | undefined; // the page also gets longer when its sections load, without a scroll
function spy() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const el = route.path === '/' ? document.getElementById('instructors') : null;
    atInstructors.value = !!el && el.getBoundingClientRect().top <= window.innerHeight * 0.4;
  });
}
onMounted(() => {
  window.addEventListener('scroll', spy, { passive: true });
  window.addEventListener('resize', spy, { passive: true });
  grow = new ResizeObserver(spy);
  grow.observe(document.body);
  spy();
});
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  grow?.disconnect();
  window.removeEventListener('scroll', spy);
  window.removeEventListener('resize', spy);
});
watch(() => route.path, spy, { flush: 'post' });
const section = computed(() => {
  if (route.path === '/') return atInstructors.value ? 'instructors' : 'courses';
  if (route.path.startsWith('/instructors/')) return 'instructors';
  if (route.path.startsWith('/courses/')) return 'courses';
  if (route.path.startsWith('/profile') || route.path.startsWith('/learn/')) return 'learning';
  return route.path.startsWith('/messages') ? 'messages' : '';
});
const isActive = (s: string) => ({ class: { active: section.value === s }, 'aria-current': section.value === s ? ('true' as const) : undefined });
</script>

<template>
  <v-app-bar flat color="background" border="b" height="72">
    <v-container fluid class="bar d-flex align-center py-0">
      <v-app-bar-nav-icon v-if="!mdAndUp" aria-label="Open menu" @click="drawer = !drawer" />
      <router-link to="/" class="d-flex align-center text-decoration-none mr-6 brand-link" aria-label="Online Training home">
        <BrandMark class="mr-2" />
        <span class="brand-name d-none d-sm-inline">Online Training</span>
      </router-link>
      <template v-if="mdAndUp">
        <nav aria-label="Main" class="d-flex align-center ga-6 main-nav">
          <a href="/" v-bind="isActive('courses')" @click.exact.prevent="toCourses">Courses</a>
          <a href="/#instructors" v-bind="isActive('instructors')" @click.prevent="toInstructors">Instructors</a>
          <router-link v-if="auth.user && auth.user.role !== 'PARTNER'" to="/profile" active-class="" exact-active-class="" v-bind="isActive('learning')">My learning</router-link>
          <router-link v-if="auth.user && auth.user.role !== 'PARTNER'" to="/messages" active-class="" exact-active-class="" v-bind="isActive('messages')">Messages</router-link>
        </nav>
      </template>
      <v-spacer />
      <template v-if="auth.user">
        <div class="d-flex align-center ga-2">
          <NotificationBell framed />
          <AccountMenu place="site" />
        </div>
      </template>
      <template v-else>
        <v-btn variant="text" to="/login" class="font-weight-medium">Log in</v-btn>
        <v-btn color="primary" variant="flat" to="/register" class="ml-3">Sign up</v-btn>
      </template>
    </v-container>
  </v-app-bar>
  <v-navigation-drawer v-if="!mdAndUp" v-model="drawer" temporary color="surface-variant">
    <v-list nav>
      <v-list-item href="/" title="Courses" :active="section === 'courses'" prepend-icon="mdi-book-open-page-variant-outline" @click.prevent="toCourses" />
      <v-list-item href="/#instructors" title="Instructors" :active="section === 'instructors'" prepend-icon="mdi-account-tie-outline" @click.prevent="toInstructors" />
      <template v-if="auth.user && auth.user.role !== 'PARTNER'">
        <v-list-item to="/profile" title="My learning" prepend-icon="mdi-school-outline" />
        <v-list-item to="/messages" title="Messages" prepend-icon="mdi-message-outline" />
      </template>
    </v-list>
  </v-navigation-drawer>
</template>

<style scoped>
/* Full width, same edges as the staff (admin) top bar: brand at the far left, account at the far right. */
.bar {
  max-width: none;
  padding-left: 22px;
  padding-right: 24px;
}
@media (max-width: 600px) {
  .bar {
    padding-left: 8px;
    padding-right: 16px;
  }
}
.brand-name {
  color: var(--ot-text);
  font-weight: 600;
  font-size: 17px;
}
.brand-link {
  min-height: var(--ot-control-h);
  min-width: var(--ot-control-h);
  justify-content: center;
  border-radius: var(--ot-radius-control);
}
.main-nav a {
  display: inline-flex;
  align-items: center;
  min-height: var(--ot-control-h);
  padding: 0 var(--ot-space-0-5);
  border-bottom: 2px solid transparent;
  color: var(--ot-muted);
  text-decoration: none;
  font-size: var(--ot-fs-base);
  font-weight: 500;
  transition: color var(--ot-transition), border-color var(--ot-transition);
}
.main-nav a:hover {
  color: var(--ot-text);
}
.main-nav a.active {
  color: var(--ot-text);
  border-bottom-color: var(--ot-accent);
}
</style>
