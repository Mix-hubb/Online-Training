<script setup lang="ts">
// Cookie consent banner: accept all, reject the optional ones, or choose. "Cookie settings" in the footer opens it again.
import { ref, watch } from 'vue';
import { useConsent } from '@/composables/useConsent';

const { consent, open, save, close } = useConsent();
const details = ref(false);
const analytics = ref(false);
watch(
  open,
  (o) => {
    if (!o) return;
    analytics.value = consent.value?.analytics ?? false;
    details.value = !!consent.value; // coming back to change an answer: show the choices
  },
  { immediate: true },
);
</script>

<template>
  <section v-if="open" class="cookies" role="region" aria-labelledby="ck-h">
    <div class="d-flex align-start ga-3">
      <span class="ic" aria-hidden="true"><v-icon icon="mdi-cookie-outline" size="22" /></span>
      <div class="flex-grow-1">
        <h2 id="ck-h">Cookies on this site</h2>
        <p>
          We use necessary cookies to keep you logged in and the site working. With your permission we may also use optional cookies to see how the site is used.
          <router-link to="/privacy#cookies">Privacy Policy</router-link>
        </p>
      </div>
      <v-btn v-if="consent" icon="mdi-close" variant="text" size="small" aria-label="Close without changes" @click="close" />
    </div>
    <ul v-if="details" class="kinds">
      <li>
        <span><strong>Necessary</strong><small>Login, security and your cookie choice. The site does not work without them.</small></span>
        <span class="always">Always on</span>
      </li>
      <li>
        <label for="ck-an"><strong>Analytics</strong><small>Visitor statistics that help us improve the site. Not used at the moment: we will only turn them on for people who allow it.</small></label>
        <v-switch id="ck-an" v-model="analytics" color="primary" density="compact" hide-details inset aria-label="Analytics cookies" />
      </li>
    </ul>
    <div class="acts">
      <v-btn v-if="details" variant="outlined" @click="save(analytics)">Save my choices</v-btn>
      <v-btn v-else variant="text" @click="details = true">Customize</v-btn>
      <v-btn variant="outlined" @click="save(false)">Reject all</v-btn>
      <v-btn color="primary" @click="save(true)">Accept all</v-btn>
    </div>
  </section>
</template>

<style scoped>
.cookies {
  position: fixed;
  z-index: 1900;
  left: 24px;
  bottom: 24px;
  width: min(520px, calc(100vw - 48px));
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  padding: 20px;
  border: 1px solid var(--ot-border);
  border-radius: var(--ot-radius-card);
  background: var(--ot-surface);
  box-shadow: var(--ot-shadow-pop);
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.ic {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ot-hl-tint);
  color: var(--ot-hl-text);
}
h2 {
  margin: 0 0 4px;
  font-size: 17px;
  font-weight: 700;
}
p {
  margin: 0;
  font-size: var(--ot-fs-sm);
  line-height: 1.6;
  color: var(--ot-text-2);
}
p a {
  color: var(--ot-accent-strong);
}
.kinds {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--ot-border);
  border-radius: var(--ot-radius-control);
}
.kinds li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 14px;
  font-size: var(--ot-fs-sm);
}
.kinds li + li {
  border-top: 1px solid var(--ot-border);
}
.kinds small {
  display: block;
  margin-top: 2px;
  font-size: var(--ot-fs-xs);
  line-height: 1.5;
  color: var(--ot-muted);
}
.kinds .v-switch {
  flex: none;
}
.always {
  flex: none;
  font-size: var(--ot-fs-xs);
  font-weight: 600;
  color: var(--ot-success);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
@media (max-width: 600px) {
  .cookies {
    left: 12px;
    bottom: 12px;
    width: calc(100vw - 24px);
    padding: 16px;
  }
  .acts .v-btn {
    flex: 1 1 auto;
  }
}
</style>
