<script setup lang="ts" generic="T extends string">
// Tabs with an icon, a label and a count. The page draws the panel: id = panel, aria-labelledby = `tab-${value}`.
const props = defineProps<{ tabs: { v: T; label: string; icon: string; n?: number }[]; labelledby: string; panel: string }>();
const model = defineModel<T>({ required: true });
/** Left and right arrows move between the tabs. */
function move(d: 1 | -1) {
  const i = props.tabs.findIndex((x) => x.v === model.value);
  const next = props.tabs[(i + d + props.tabs.length) % props.tabs.length]!.v;
  model.value = next;
  document.getElementById(`tab-${next}`)?.focus();
}
</script>

<template>
  <div role="tablist" :aria-labelledby="labelledby" class="tabs" @keydown.right.prevent="move(1)" @keydown.left.prevent="move(-1)">
    <button v-for="x in tabs" :id="`tab-${x.v}`" :key="x.v" type="button" role="tab" :aria-selected="model === x.v" :aria-controls="panel" :tabindex="model === x.v ? 0 : -1" :class="{ on: model === x.v }" @click="model = x.v">
      <v-icon :icon="x.icon" size="24" aria-hidden="true" /><span>{{ x.label }}</span><span v-if="x.n" class="count" :class="{ on: model === x.v }">{{ x.n }}</span>
    </button>
  </div>
</template>

<style scoped>
.tabs {
  display: flex;
  border-bottom: 1px solid var(--ot-border);
}
.tabs button {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  margin-bottom: -1px;
  padding: 0 20px;
  border: 0;
  border-bottom: 3px solid transparent;
  background: none;
  font-family: var(--ot-font-display);
  font-size: 17px;
  font-weight: 700;
  color: var(--ot-muted);
  cursor: pointer;
  transition: color var(--ot-transition), border-color var(--ot-transition);
}
.tabs button:hover {
  color: var(--ot-text);
}
.tabs button.on {
  color: var(--ot-accent-strong);
  border-bottom-color: var(--ot-accent);
}
.count {
  min-width: 22px;
  padding: 0 6px;
  border-radius: 11px;
  background: var(--ot-border);
  color: var(--ot-text-2);
  font-family: var(--ot-font);
  font-size: 12px;
  font-weight: 700;
  line-height: 22px;
  text-align: center;
}
.count.on {
  background: var(--ot-accent);
  color: #fff;
}
@media (max-width: 600px) {
  .tabs button {
    flex: 1;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    padding: 8px 4px;
    font-size: 13px;
    line-height: 1.25;
  }
  .count {
    display: none;
  }
}
</style>
