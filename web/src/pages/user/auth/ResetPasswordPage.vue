<script setup lang="ts">
// /reset-password?token=... -> set a new password.
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import AuthMessageCard from '@/components/auth/AuthMessageCard.vue';
import NewPasswordFields from '@/components/auth/NewPasswordFields.vue';
import * as authApi from '@/api/auth';
import { errorMessage } from '@/api/client';
import { passwordOk } from '@/utils/rules';
import { showSaved } from '@/utils/saveSuccess';

const route = useRoute();
const token = String(route.query.token ?? '');
const pw = ref('');
const pw2 = ref('');
const busy = ref(false);
const state = ref<'form' | 'done' | 'invalid'>(token ? 'form' : 'invalid');
const err = ref('');
async function submit() {
  err.value = '';
  if (!passwordOk(pw.value)) return void (err.value = 'The new password does not meet every rule yet.');
  if (pw.value !== pw2.value) return void (err.value = 'The passwords do not match.');
  busy.value = true;
  try {
    await authApi.resetPassword(token, pw.value);
    state.value = 'done';
    showSaved('Password saved');
  } catch (e) {
    err.value = errorMessage(e);
    if (!err.value.toLowerCase().includes('password')) state.value = 'invalid';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AuthMessageCard v-if="state === 'done'" title="Password updated" icon="mdi-check-circle-outline" tone="success">
    <p class="text-body-2 text-muted mb-6">You can now log in with your new password.</p>
    <v-btn color="primary" block to="/login">Log in</v-btn>
  </AuthMessageCard>
  <AuthMessageCard v-else-if="state === 'invalid'" title="This link has expired or is invalid" icon="mdi-link-off" tone="warning">
    <p class="text-body-2 text-muted mb-6">Reset links work once and for 1 hour. Ask for a new one.</p>
    <v-btn color="primary" block to="/forgot-password">Send a new link</v-btn>
  </AuthMessageCard>
  <AuthMessageCard v-else title="Set a new password" icon="mdi-lock-reset">
    <v-alert v-if="err" type="error" variant="tonal" density="compact" class="mb-4">{{ err }}</v-alert>
    <v-form class="auth-form" @submit.prevent="submit">
      <NewPasswordFields v-model="pw" v-model:repeat="pw2" label="New password" />
      <v-btn type="submit" color="primary" block size="large" :loading="busy">Save password</v-btn>
    </v-form>
  </AuthMessageCard>
</template>
