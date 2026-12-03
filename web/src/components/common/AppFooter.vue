<script setup lang="ts">
// Footer (mockup): brand + description, Learn, Account, Contact (LandingSection "footer": address, phone, email,
// website and social links, each with its icon and a working link), copyright row.
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import BrandMark from './BrandMark.vue';
import PlatformIcon from './PlatformIcon.vue';
import { useConsent } from '@/composables/useConsent';
import { useLanding } from '@/composables/useLanding';
import { contactLinks, type FooterContent } from '@/utils/contact';
import { smoothScrollTo } from '@/utils/smoothScroll';

const { landing, load } = useLanding();
onMounted(load);
const route = useRoute();
const router = useRouter();
const { openSettings } = useConsent();
// The home page already shows the scrolling partner strip, so the footer row is left out there (mockup).
const partners = computed(() => (route.name === 'home' ? [] : landing.value?.partners ?? []));
const footer = computed(() => (landing.value?.sections?.footer?.content ?? {}) as FooterContent);
const contacts = computed(() => contactLinks(footer.value));

/** Shows the course list with or without the "free" filter, from any page and whatever is selected there now. */
async function toCatalog(price?: 'free') {
  const query = price ? { price } : {};
  if (route.path !== '/') return void router.push({ path: '/', query, hash: '#catalog' }); // the home page glides there once loaded
  await router.push({ path: '/', query, state: { keepScroll: true } });
  const el = document.getElementById('catalog');
  if (!el) return;
  el.focus({ preventScroll: true });
  void smoothScrollTo(el.getBoundingClientRect().top + window.scrollY - 88);
}
</script>

<template>
  <v-footer class="d-block pa-0 site-footer">
    <div class="footer-inner">
      <div class="footer-cols">
        <div class="col-brand">
          <div class="d-flex align-center ga-2 brand"><BrandMark /><span>Online Training</span></div>
          <p>Practical video courses for people who work in mining. Learn at your own pace and earn a certificate.</p>
        </div>
        <div class="col-links">
          <div class="col-title">Learn</div>
          <a href="/#catalog" @click.exact.prevent="toCatalog()">All courses</a>
          <a href="/?price=free#catalog" @click.exact.prevent="toCatalog('free')">Free courses</a>
          <router-link to="/profile">My learning</router-link>
        </div>
        <div class="col-links">
          <div class="col-title">Account</div>
          <router-link to="/login">Log in</router-link>
          <router-link to="/profile/orders">Orders</router-link>
          <router-link to="/certificates">Verify a certificate</router-link>
        </div>
        <div class="col-contact" :class="{ long: contacts.length > 5 }">
          <div class="col-title">Contact</div>
          <div>{{ footer.companyName || 'Hidden Mines Co., Ltd.' }}</div>
          <div class="contacts" :style="{ '--rows': Math.ceil(contacts.length / 2) }">
            <a v-for="c in contacts" :key="c.platform + c.url" :href="c.url" :target="c.external ? '_blank' : undefined" :rel="c.external ? 'noopener' : undefined" class="contact">
              <PlatformIcon :platform="c.platform" />
              <span>{{ c.label }}</span>
            </a>
          </div>
        </div>
      </div>
      <div v-if="partners.length" class="footer-partners" aria-label="Our partners">
        <span class="col-title mb-0">Our partners</span>
        <component :is="p.websiteUrl ? 'a' : 'span'" v-for="p in partners" :key="p.id" :href="p.websiteUrl ?? undefined" target="_blank" rel="noopener" class="flogo" :title="p.name">
          <img v-if="p.logoUrl" :src="p.logoUrl" :alt="p.name" />
          <span v-else>{{ p.name }}</span>
        </component>
      </div>
      <div class="footer-bottom">
        <span>© 2026 Hidden Mines Co., Ltd. All rights reserved.</span>
        <nav class="legal-links" aria-label="Legal">
          <router-link to="/terms">Terms of Service</router-link>
          <router-link to="/privacy">Privacy Policy</router-link>
          <button type="button" @click="openSettings">Cookie settings</button>
        </nav>
      </div>
    </div>
  </v-footer>
</template>

<style scoped>
.site-footer {
  position: relative;
  background: var(--ot-navy) !important;
  color: var(--ot-on-navy-muted);
}
/* Thin blue-to-amber line on top */
.site-footer::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 3px;
  background: linear-gradient(90deg, var(--ot-accent) 0%, var(--ot-topic-2-fg) 50%, var(--ot-hl) 100%);
}
.site-footer a:focus-visible {
  outline-color: var(--ot-hl);
}
.footer-inner {
  max-width: var(--ot-page-max);
  margin: 0 auto;
  padding: 48px var(--ot-gutter) 24px;
}
.footer-cols {
  display: flex;
  flex-wrap: wrap;
  gap: 40px 64px;
  font-size: 14px;
}
.col-brand {
  flex: 1 1 280px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.col-brand p {
  margin: 0;
  line-height: 1.6;
  max-width: 340px;
}
.brand {
  color: var(--ot-surface);
  font-family: var(--ot-font-display);
  font-weight: 700;
  font-size: 18px;
}
.col-links {
  flex: 0 1 160px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.col-contact {
  flex: 1 1 260px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  line-height: 1.5;
}
.col-title {
  color: var(--ot-surface);
  font-family: var(--ot-font-display);
  font-weight: 600;
  margin-bottom: 4px;
}
/* More than 5 links: a second column instead of one long list. */
.col-contact.long {
  flex-basis: 340px;
}
.contacts {
  display: grid;
  gap: 10px 24px;
}
.long .contacts {
  grid-auto-flow: column;
  grid-template-rows: repeat(var(--rows), auto);
  justify-content: start;
}
.contact {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: fit-content;
  color: var(--ot-on-navy-muted);
  text-decoration: none;
  overflow-wrap: anywhere;
  transition: color var(--ot-transition);
}
.contact:hover {
  color: var(--ot-surface);
  text-decoration: underline;
}
.col-links a {
  color: var(--ot-on-navy-muted);
  text-decoration: none;
  transition: color var(--ot-transition);
}
.col-links a:hover {
  color: var(--ot-surface);
  text-decoration: underline;
}
.footer-partners {
  margin-top: 36px;
  padding-top: 20px;
  border-top: 1px solid var(--ot-navy-2);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px 32px;
  font-size: 14px;
}
/* Partner logos: no tile, grey at rest, real colors on hover or focus (same as the home page strip). */
.flogo {
  height: 48px;
  min-width: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--ot-radius-control);
  font-size: 14px;
  font-weight: 600;
  color: var(--ot-on-navy-muted);
  text-decoration: none;
  filter: grayscale(1);
  opacity: 0.7;
  transition: filter var(--ot-transition), opacity var(--ot-transition), color var(--ot-transition);
}
.flogo:hover,
.flogo:focus-visible {
  filter: none;
  opacity: 1;
  color: var(--ot-on-navy);
}
.flogo img {
  display: block;
  height: 40px;
  width: auto;
  max-width: 180px;
  object-fit: contain;
}
.footer-bottom {
  margin-top: 32px;
  padding-top: 20px;
  border-top: 1px solid var(--ot-navy-2);
  font-size: 13px;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 24px;
  padding-right: 72px; /* the round support button sits here */
}
.legal-links {
  display: flex;
  gap: 20px;
}
.legal-links a,
.legal-links button {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ot-on-navy-muted);
  text-decoration: none;
  cursor: pointer;
}
.legal-links a:hover,
.legal-links button:hover {
  color: var(--ot-surface);
  text-decoration: underline;
}
</style>
