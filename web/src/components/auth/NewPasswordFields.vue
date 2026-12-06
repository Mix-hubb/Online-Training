<script setup lang="ts">
// New password, and the same password once more (sign-up, reset, change).
// Rules (2026-12-07): hidden while the box is empty. From the first letter typed, the rules still missing show in red and
// each one goes away as soon as it is met; when every rule is met, one green line says so.
import { computed, ref } from 'vue';
import { passwordChecks, passwordOk } from '@/utils/rules';

const props = defineProps<{ label?: string; email?: string; name?: string }>();
const pw = defineModel<string>({ required: true });
const repeat = defineModel<string>('repeat', { required: true });
const show = ref(false);
const who = computed(() => ({ email: props.email, name: props.name }));
const missing = computed(() => passwordChecks(pw.value, who.value).filter((c) => !c.ok));
const rule = (v: string) => passwordOk(v ?? '', who.value) || 'The password does not meet every rule yet';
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
      hide-details
      :rules="[rule]"
      :append-inner-icon="show ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
      @click:append-inner="show = !show"
    />
    <div id="pw-rules" aria-live="polite">
      <template v-if="pw">
        <ul v-if="missing.length" class="rules" aria-label="Your password still needs">
          <li v-for="c in missing" :key="c.text">
            <v-icon icon="mdi-close-circle-outline" size="16" aria-hidden="true" />{{ c.text }}
          </li>
        </ul>
        <p v-else class="rules ok"><v-icon icon="mdi-check-circle-outline" size="16" aria-hidden="true" />Password meets every rule</p>
      </template>
    </div>
    <v-text-field v-model="repeat" label="Repeat password" :type="show ? 'text' : 'password'" autocomplete="new-password" maxlength="72" hide-details="auto" :rules="[(v: string) => v === pw || 'The passwords do not match']" />
  </div>
</template>

<style scoped>
#pw-rules:empty {
  display: none;
}
.rules {
  list-style: none;
  margin: -8px 0 0; /* belongs to the password box above */
  padding: 10px 14px;
  border-radius: var(--ot-radius-control);
  background: var(--ot-danger-bg);
  display: flex;
  flex-direction: column;
  gap: 6px;
  text-align: left;
}
.rules li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--ot-fs-xs);
  line-height: 1.4;
  color: var(--ot-danger);
}
.rules .v-icon {
  flex: none;
}
.rules.ok {
  flex-direction: row;
  align-items: center;
  gap: 8px;
  background: var(--ot-success-bg);
  color: var(--ot-success);
  font-size: var(--ot-fs-xs);
}
</style>
