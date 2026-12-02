<script setup lang="ts">
// Own name and photo (PATCH /auth/me), 2026-12-02. Learners use it in a dialog on Profile; instructors on
// My application; admins in Settings. The name shows on certificates, reviews, messages and the instructor page.
import { computed, onBeforeUnmount, ref } from 'vue';
import * as authApi from '@/api/auth';
import { errorMessage, fileToBase64 } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { initials } from '@/utils/format';

const props = defineProps<{ cancelable?: boolean; hint?: string }>();
const emit = defineEmits<{ saved: []; cancel: [] }>();

const auth = useAuthStore();
const MAX_PHOTO = 5 * 1024 * 1024;
const name = ref(auth.user?.name ?? '');
const photo = ref<{ file: File; preview: string } | null>(null);
const removePhoto = ref(false);
const saving = ref(false);
const err = ref('');
const done = ref(false);
const shownPhoto = computed(() => (photo.value ? photo.value.preview : removePhoto.value ? null : (auth.user?.avatarUrl ?? null)));
const changed = computed(() => name.value.trim() !== (auth.user?.name ?? '') || !!photo.value || removePhoto.value);

function clearPhoto() {
  if (photo.value) URL.revokeObjectURL(photo.value.preview);
  photo.value = null;
}
onBeforeUnmount(clearPhoto);

function pick(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (!f) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) return void (err.value = 'Choose a JPG, PNG or WebP image.');
  if (f.size > MAX_PHOTO) return void (err.value = 'The photo must be 5 MB or smaller.');
  err.value = '';
  done.value = false;
  clearPhoto();
  photo.value = { file: f, preview: URL.createObjectURL(f) };
  removePhoto.value = false;
}
function remove() {
  clearPhoto();
  removePhoto.value = true;
  done.value = false;
}
async function save() {
  const n = name.value.trim();
  if (!n) return void (err.value = 'Enter your name.');
  saving.value = true;
  err.value = '';
  try {
    const avatar = photo.value ? { name: photo.value.file.name, dataBase64: await fileToBase64(photo.value.file) } : removePhoto.value ? null : undefined;
    const r = await authApi.updateMe({ name: n, ...(avatar !== undefined ? { avatar } : {}) });
    auth.setUser(r.user);
    clearPhoto();
    removePhoto.value = false;
    name.value = r.user.name;
    done.value = true;
    emit('saved');
  } catch (e) {
    err.value = errorMessage(e);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <form class="d-flex flex-column ga-4" @submit.prevent="save">
    <div class="d-flex align-center ga-4">
      <v-avatar size="72" color="primary-tint">
        <v-img v-if="shownPhoto" :src="shownPhoto" alt="Your photo" cover referrerpolicy="no-referrer" />
        <span v-else class="font-weight-bold text-h6" style="color: var(--ot-accent-tint-text)">{{ initials(name || auth.user?.name || '') }}</span>
      </v-avatar>
      <div class="d-flex flex-column ga-2 align-start">
        <div class="d-flex flex-wrap ga-2">
          <v-btn variant="outlined" size="small" prepend-icon="mdi-camera-outline" tag="label">
            {{ shownPhoto ? 'Change photo' : 'Add photo' }}
            <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" aria-label="Choose a profile photo" @change="pick" />
          </v-btn>
          <v-btn v-if="shownPhoto" variant="text" size="small" color="error" @click="remove">Remove photo</v-btn>
        </div>
        <span class="text-caption text-muted">JPG, PNG or WebP, up to 5 MB</span>
      </div>
    </div>
    <v-text-field
      v-model="name"
      label="Name"
      :maxlength="100"
      autocomplete="name"
      :hint="props.hint ?? 'Shown on your certificates, reviews and messages'"
      persistent-hint
      @update:model-value="done = false"
    />
    <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
    <div class="d-flex align-center ga-3" :class="{ 'justify-end': props.cancelable }">
      <span v-if="done && !props.cancelable" class="text-caption text-success" role="status">Saved</span>
      <v-btn v-if="props.cancelable" variant="text" :disabled="saving" @click="emit('cancel')">Cancel</v-btn>
      <v-btn type="submit" color="primary" variant="flat" :loading="saving" :disabled="!changed && !props.cancelable">Save</v-btn>
    </div>
  </form>
</template>
