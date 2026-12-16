<script setup lang="ts">
// Own photo and name at the top of Profile, edited in place and saved one at a time (PATCH /auth/me).
// Photo: click it, choose a file, see it, Save. Name: click it, type, Save. Staff are sent to their own area.
import { nextTick, onBeforeUnmount, ref } from 'vue';
import * as authApi from '@/api/auth';
import { errorMessage, fileToBase64 } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { initials } from '@/utils/format';
import { checkPhoto, PHOTO_TYPES } from '@/utils/photo';
import { showSaved } from '@/utils/saveSuccess';

defineProps<{ staffTo?: string | null; hint?: string }>();
const emit = defineEmits<{ saved: [] }>();
const auth = useAuthStore();
const err = ref('');
const busy = ref<'photo' | 'name' | null>(null);

// The chosen photo, not saved yet. file null = remove the current one.
const draft = ref<{ file: File | null; preview: string | null } | null>(null);
function dropDraft() {
  if (draft.value?.preview) URL.revokeObjectURL(draft.value.preview);
  draft.value = null;
}
onBeforeUnmount(dropDraft);
function pick(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (!f) return;
  err.value = checkPhoto(f);
  if (err.value) return;
  dropDraft();
  draft.value = { file: f, preview: URL.createObjectURL(f) };
}
function removePhoto() {
  dropDraft();
  err.value = '';
  draft.value = { file: null, preview: null };
}
function cancelPhoto() {
  dropDraft();
  err.value = '';
}

const naming = ref(false);
const name = ref('');
async function closeName() {
  naming.value = false;
  err.value = '';
  await nextTick();
  document.getElementById('own-name')?.focus();
}
function openName() {
  name.value = auth.user?.name ?? '';
  err.value = '';
  naming.value = true;
}

async function send(what: 'photo' | 'name', body: () => Promise<Parameters<typeof authApi.updateMe>[0]>) {
  if (busy.value) return;
  busy.value = what;
  err.value = '';
  try {
    auth.setUser((await authApi.updateMe(await body())).user);
    if (what === 'photo') dropDraft();
    else await closeName();
    showSaved(what === 'photo' ? 'Photo saved' : 'Name saved');
    emit('saved');
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    busy.value = null;
  }
}
function savePhoto() {
  const f = draft.value?.file;
  void send('photo', async () => ({ avatar: f ? { name: f.name, dataBase64: await fileToBase64(f) } : null }));
}
function saveName() {
  const n = name.value.trim();
  if (!n) return void (err.value = 'Enter your name.');
  if (n === auth.user?.name) return void closeName();
  void send('name', async () => ({ name: n }));
}
</script>

<template>
  <div class="who">
    <div class="photo">
      <component :is="staffTo ? 'router-link' : 'label'" :to="staffTo ?? undefined" class="face" :title="staffTo ? 'Edit profile' : 'Change photo'" :aria-label="staffTo ? 'Edit profile photo' : undefined">
        <v-avatar size="144" color="primary-tint">
          <v-img v-if="draft ? draft.preview : auth.user?.avatarUrl" :src="(draft ? draft.preview : auth.user?.avatarUrl) ?? ''" alt="" cover referrerpolicy="no-referrer" />
          <span v-else class="letters">{{ initials(auth.user?.name ?? '') }}</span>
        </v-avatar>
        <span class="veil" aria-hidden="true"><v-icon icon="mdi-pencil-outline" /></span>
        <input v-if="!staffTo" type="file" :accept="PHOTO_TYPES.join()" class="sr-only" aria-label="Choose a profile photo" :disabled="!!busy" @change="pick" />
      </component>
      <button v-if="!staffTo && !draft && auth.user?.avatarUrl" type="button" class="bin" title="Remove photo" aria-label="Remove photo" @click="removePhoto"><v-icon icon="mdi-delete-outline" size="20" aria-hidden="true" /></button>
    </div>
    <div v-if="draft" class="photo-acts">
      <span class="text-body-2 text-muted" role="status">{{ draft.file ? 'New photo, not saved yet' : 'Photo will be removed' }}</span>
      <div class="d-flex ga-2">
        <v-btn variant="text" :disabled="busy === 'photo'" @click="cancelPhoto">Cancel</v-btn>
        <v-btn color="primary" :loading="busy === 'photo'" @click="savePhoto">Save photo</v-btn>
      </div>
    </div>

    <form v-if="naming" class="name-form" @submit.prevent="saveName" @keydown.esc.prevent="closeName">
      <v-text-field v-model="name" aria-label="Name" :maxlength="100" autocomplete="name" autofocus hide-details :disabled="busy === 'name'" />
      <p class="text-caption text-muted ma-0">{{ hint ?? 'Shown on your certificates, reviews and messages' }}</p>
      <div class="d-flex justify-center ga-2">
        <v-btn variant="text" :disabled="busy === 'name'" @click="closeName">Cancel</v-btn>
        <v-btn type="submit" color="primary" :loading="busy === 'name'">Save name</v-btn>
      </div>
    </form>
    <h1 v-else>
      <component :is="staffTo ? 'router-link' : 'button'" id="own-name" :to="staffTo ?? undefined" :type="staffTo ? undefined : 'button'" class="name" title="Edit name" @click="staffTo || openName()">
        {{ auth.user?.name }}<span class="sr-only">, edit name</span><span class="end" aria-hidden="true"><v-icon icon="mdi-pencil-outline" size="20" class="pen" /></span>
      </component>
    </h1>
    <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
  </div>
</template>

<style scoped>
.who {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
}
.photo {
  position: relative;
  margin-top: -80px;
}
.face {
  position: relative;
  display: block;
  border: 5px solid var(--ot-surface);
  border-radius: 50%;
  background: var(--ot-surface);
  box-shadow: var(--ot-shadow-card);
  line-height: 0;
  cursor: pointer;
}
.letters {
  font-size: 46px;
  font-weight: 700;
  color: var(--ot-accent-tint-text);
}
.veil {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgb(19 36 61 / 60%);
  color: #fff;
  font-size: 26px;
  opacity: 0;
  transition: opacity var(--ot-transition);
}
.face:hover .veil,
.face:focus-visible .veil,
.face:has(input:focus-visible) .veil {
  opacity: 1;
}
.face:focus-visible,
.face:has(input:focus-visible) {
  outline: 3px solid var(--ot-accent);
  outline-offset: 2px;
}
/* No mouse to point with: a small pencil badge that is always there. */
@media (hover: none) {
  .veil,
  .face:has(input:focus-visible) .veil {
    inset: auto auto 2px 2px;
    width: 40px;
    height: 40px;
    border: 3px solid var(--ot-surface);
    background: var(--ot-accent);
    font-size: 15px;
    opacity: 1;
  }
}
.bin {
  position: absolute;
  right: 0;
  bottom: 0;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 3px solid var(--ot-surface);
  border-radius: 50%;
  background: var(--ot-info-bg);
  color: var(--ot-text-2);
  cursor: pointer;
}
.bin:hover {
  color: var(--ot-danger);
}
.photo-acts,
.name-form {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}
.name-form {
  align-items: stretch;
  width: min(100%, 380px);
}
.name-form :deep(input) {
  font-size: 20px;
  font-weight: 600;
  text-align: center;
}
h1 {
  margin: 8px 0 0;
  font-size: 26px;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
/* The pencil hangs after the last letter and takes no room, so the name stays centred. */
.name {
  display: inline-block;
  min-height: 44px;
  padding: 4px 34px;
  border: 0;
  border-radius: var(--ot-radius-control);
  background: none;
  color: inherit;
  font: inherit;
  text-decoration: none;
  cursor: pointer;
}
.end {
  position: relative;
}
.pen {
  position: absolute;
  top: 50%;
  left: 8px;
  transform: translateY(-50%);
  color: var(--ot-muted);
}
.name:hover,
.name:hover .pen {
  color: var(--ot-accent-strong);
}
.bin:focus-visible,
.name:focus-visible {
  outline: 3px solid var(--ot-accent);
  outline-offset: 2px;
}
</style>
