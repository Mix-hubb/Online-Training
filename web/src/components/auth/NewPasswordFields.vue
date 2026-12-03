<script setup lang="ts">
// New password with a live checklist, and the same password once more (sign-up, reset, change).
import { computed, ref } from 'vue';
import { passwordChecks, passwordOk } from '@/utils/rules';

const props = defineProps<{ label?: string; email?: string; name?: string }>();
const pw = defineModel<string>({ required: true });
const repeat = defineModel<string>('repeat', { required: true });
const show = ref(false);
const who = computed(() => ({ email: props.email, name: props.name }));
const checks = computed(() => passwordChecks(pw.value, who.value));
</script>

<template>
  <div class="auth-form">
    <v-text-field
      v-model="pw"
      :label="label ?? 'Password'"
      :type="show ? 'text' : 'password'"
      autocomplete="new-password"
      maxlength="72"
      aria-describedby="pw-rules"
      hide-details="auto"
      :rules="[(v: string) => passwordOk(v ?? '', who) || 'The password does not meet every rule yet']"
      :append-inner-icon="show ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
      @click:append-inner="show = !show"
    />
    <ul id="pw-rules" class="rules" aria-label="Password rules">
      <li v-for="c in checks" :key="c.text" :class="{ ok: c.ok }">
        <v-icon :icon="c.ok ? 'mdi-check-circle' : 'mdi-circle-outline'" size="16" aria-hidden="true" />{{ c.text }}<span class="sr-only">{{ c.ok ? ' (done)' : ' (not yet)' }}</span>
      </li>
    </ul>
    <v-text-field v-model="repeat" label="Repeat password" :type="show ? 'text' : 'password'" autocomplete="new-password" maxlength="72" hide-details="auto" :rules="[(v: string) => v === pw || 'The passwords do not match']" />
  </div>
</template>

<style scoped>
.rules {
  list-style: none;
  margin: -8px 0 0; /* belongs to the password box above */
  padding: 12px 14px;
  border-radius: var(--ot-radius-control);
  background: var(--ot-deep);
  display: grid;
  grid-template-columns: auto auto;
  gap: 8px 12px;
  text-align: left;
}
.rules li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--ot-fs-xs);
  line-height: 1.4;
  color: var(--ot-muted);
}
.rules li:last-child {
  grid-column: 1 / -1;
}
.rules li.ok {
  color: var(--ot-success);
}
.rules .v-icon {
  flex: none;
}
</style>
