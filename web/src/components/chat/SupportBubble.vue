<script setup lang="ts">
// Round button at the bottom right of every page (not for admins): private chat with the support team.
// One running conversation: a message goes to the thread on screen (the newest one), or starts the first one.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import MessageComposer from './MessageComposer.vue';
import MessageList from './MessageList.vue';
import OtSelect from '@/components/common/OtSelect.vue';
import * as chatApi from '@/api/chat';
import { errorMessage } from '@/api/client';
import { useConsent } from '@/composables/useConsent';
import { useSupport } from '@/composables/useSupport';
import { useAuthStore } from '@/stores/auth';
import type { ThreadDetail, ThreadSummary } from '@/types';
import { date } from '@/utils/format';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { open, draft, threadId, show: openWith } = useSupport();
const { open: cookiesOpen } = useConsent();
const threads = ref<ThreadSummary[]>([]);
const detail = ref<ThreadDetail | null>(null);
const loading = ref(false);
const sending = ref(false);
const err = ref('');
const composer = ref<InstanceType<typeof MessageComposer> | null>(null);
const bubble = ref<HTMLButtonElement | null>(null);

const visible = computed(() => auth.loaded && auth.user?.role !== 'ADMIN');
const unread = computed(() => threads.value.reduce((n, t) => n + t.unread, 0));
const choices = computed(() => threads.value.map((t) => ({ value: t.id, title: `${t.subject} · ${date(t.lastMessageAt)}` })));

async function refresh() {
  if (!auth.user || auth.user.role === 'ADMIN') return void (threads.value = []);
  threads.value = (await chatApi.myThreads()).filter((t) => t.type === 'SUPPORT');
}
async function show(id: string | null) {
  err.value = '';
  if (!id) return void (detail.value = null);
  detail.value = await chatApi.messages(id);
  const t = threads.value.find((x) => x.id === id);
  if (t) t.unread = 0;
}
async function pick(id: string) {
  try {
    await show(id);
  } catch (e) {
    err.value = errorMessage(e);
  }
}
async function load() {
  if (!auth.user) return;
  loading.value = true;
  const wanted = threadId.value;
  const text = draft.value;
  threadId.value = null;
  draft.value = '';
  try {
    await refresh();
    await show(wanted ?? threads.value[0]?.id ?? null);
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
  await nextTick();
  if (text) composer.value?.fill(text);
  composer.value?.focus();
}
watch([open, threadId, draft], ([o, t, d], [was]) => {
  if (o && (!was || t || d)) void load();
});
watch(
  () => auth.user?.id,
  () => {
    detail.value = null;
    threads.value = [];
    if (open.value) void load();
    else void refresh().catch(() => undefined);
  },
);
// Notifications and emails about a support reply link to ?support=<conversation>.
watch(
  () => route.query.support,
  (id) => {
    if (typeof id !== 'string' || !id) return;
    const { support: _used, ...query } = route.query;
    void router.replace({ query, hash: route.hash });
    openWith('', id);
  },
  { immediate: true },
);
function close() {
  open.value = false;
  void nextTick(() => bubble.value?.focus());
}

let timer: ReturnType<typeof setInterval> | undefined;
let ticks = 0;
onMounted(() => {
  void refresh().catch(() => undefined);
  // Open: look for a reply every 15 seconds. Closed: only the unread number, once a minute.
  timer = setInterval(async () => {
    ticks++;
    if (!auth.user || document.hidden || sending.value || (!open.value && ticks % 4)) return;
    try {
      await refresh();
      const id = detail.value?.thread.id;
      if (!open.value || !id) return;
      const d = await chatApi.messages(id);
      if (detail.value?.thread.id === id && d.messages.length !== detail.value.messages.length) detail.value = d;
      const t = threads.value.find((x) => x.id === id);
      if (t) t.unread = 0;
    } catch {
      /* the next round tries again */
    }
  }, 15_000);
});
onBeforeUnmount(() => clearInterval(timer));

async function send(m: chatApi.MessageInput) {
  sending.value = true;
  err.value = '';
  try {
    let id = detail.value?.thread.id;
    if (id) await chatApi.send(id, m);
    else id = (await chatApi.openSupport(m.body.split('\n')[0].slice(0, 80).trim() || 'Support request', m)).id;
    composer.value?.reset();
    await refresh();
    await show(id);
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <div v-if="visible" class="support no-print" :class="{ lifted: cookiesOpen }">
    <section v-if="open" class="box" role="dialog" aria-labelledby="sp-h" @keydown.esc="close">
      <div class="head">
        <span class="ic" aria-hidden="true"><v-icon icon="mdi-headset" size="20" /></span>
        <span class="flex-grow-1">
          <h2 id="sp-h">Support team</h2>
          <span class="sub">Help with your account, payments and the website</span>
        </span>
        <button type="button" class="x" aria-label="Close support chat" @click="close"><v-icon icon="mdi-close" size="20" /></button>
      </div>
      <div v-if="!auth.user" class="guest">
        <p>Log in to write to our support team. Your messages stay private, and you see the answer here.</p>
        <v-btn color="primary" block :to="{ path: '/login', query: { next: route.fullPath } }" @click="open = false">Log in</v-btn>
      </div>
      <template v-else>
        <div v-if="choices.length > 1" class="pick">
          <OtSelect :model-value="detail?.thread.id ?? ''" :items="choices" label="Conversation" @update:model-value="pick(String($event))" />
        </div>
        <div v-if="err" class="callout danger ma-3" role="alert">{{ err }}</div>
        <div v-if="loading && !detail" class="wait"><v-progress-circular indeterminate color="primary" /></div>
        <MessageList v-else-if="detail" :messages="detail.messages" class="msgs" />
        <div v-else class="wait text-body-2 text-muted">How can we help you? Write your question below. For a question about a lesson, use "Ask the instructor" on the course page.</div>
        <MessageComposer ref="composer" compact :loading="sending" placeholder="Write to support" @send="send" />
      </template>
    </section>
    <button
      ref="bubble"
      type="button"
      class="bubble"
      :aria-expanded="open"
      :aria-label="open ? 'Close support chat' : unread ? `Support chat, ${unread} unread` : 'Support chat'"
      @click="open ? close() : (open = true)"
    >
      <v-icon :icon="open ? 'mdi-chevron-down' : 'mdi-headset'" size="28" />
      <span v-if="unread && !open" class="dot" aria-hidden="true">{{ unread > 9 ? '9+' : unread }}</span>
    </button>
  </div>
</template>

<style scoped>
.support {
  position: fixed;
  z-index: 1800;
  right: 24px;
  bottom: 24px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 14px;
  pointer-events: none;
}
.support > * {
  pointer-events: auto;
}
.bubble {
  position: relative;
  width: 60px;
  height: 60px;
  border: 0;
  border-radius: 50%;
  background: var(--ot-accent);
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--ot-shadow-pop);
  transition: transform var(--ot-transition), background var(--ot-transition);
}
.bubble:hover {
  background: var(--ot-accent-strong);
  transform: translateY(-2px);
}
.bubble:focus-visible,
.x:focus-visible {
  outline: 3px solid var(--ot-accent-strong);
  outline-offset: 3px;
}
.dot {
  position: absolute;
  top: -3px;
  right: -3px;
  min-width: 22px;
  height: 22px;
  padding: 0 5px;
  border-radius: 11px;
  border: 2px solid var(--ot-surface);
  background: var(--ot-danger);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 18px;
}
.box {
  width: min(390px, calc(100vw - 24px));
  height: min(600px, calc(100dvh - 130px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--ot-border);
  border-radius: var(--ot-radius-card);
  background: var(--ot-surface);
  box-shadow: var(--ot-shadow-pop);
}
.box:has(.guest) {
  height: auto;
}
.head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 12px 14px 16px;
  border-bottom: 1px solid var(--ot-border);
}
.ic {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ot-accent-tint);
  color: var(--ot-accent-strong);
}
h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
}
.sub {
  display: block;
  font-size: 12px;
  color: var(--ot-muted);
}
.x {
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ot-text-2);
  cursor: pointer;
}
.x:hover {
  background: var(--ot-raised);
}
.pick {
  padding: 10px 12px;
  border-bottom: 1px solid var(--ot-border);
}
.msgs {
  min-height: 0;
  padding: 16px;
}
.wait {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 24px;
}
.guest {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.guest p {
  margin: 0 0 4px;
  font-size: 14px;
  line-height: 1.6;
}
@media (max-width: 600px) {
  .support {
    right: 12px;
    bottom: 12px;
  }
  .bubble {
    width: 54px;
    height: 54px;
  }
  /* The cookie banner fills the bottom of a phone screen: wait until it is answered. */
  .support.lifted {
    display: none;
  }
}
</style>
