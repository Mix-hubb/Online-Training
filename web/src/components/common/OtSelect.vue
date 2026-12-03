<script setup lang="ts" generic="T extends string | null | undefined">
// The site's dropdown for filters and short pickers (instead of the browser's own <select>): a button with a styled list.
// Keyboard like a native select: arrows, Home/End, Enter/Space, Esc, Tab, and typing the first letters.
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';

const props = defineProps<{ items: { value: T; title: string }[]; id?: string; label?: string; disabled?: boolean }>();
const model = defineModel<T>();

const auto = useId();
const uid = computed(() => props.id ?? auto);
const root = ref<HTMLElement | null>(null);
const list = ref<HTMLElement | null>(null);
const open = ref(false);
const up = ref(false);
const active = ref(0);
const selected = computed(() => props.items.findIndex((i) => i.value === model.value));
const current = computed(() => props.items[selected.value]?.title ?? props.items[0]?.title ?? '');

function show() {
  if (props.disabled || open.value) return;
  const box = root.value!.getBoundingClientRect();
  const need = Math.min(props.items.length * 42 + 12, 320);
  up.value = window.innerHeight - box.bottom < need && box.top > window.innerHeight - box.bottom;
  active.value = Math.max(0, selected.value);
  open.value = true;
}
const hide = () => (open.value = false);
function pick(i: number) {
  const item = props.items[i];
  if (item) model.value = item.value;
  hide();
}

let typed = '';
let typedAt = 0;
function type(ch: string) {
  const now = Date.now();
  typed = now - typedAt > 700 ? ch : typed + ch;
  typedAt = now;
  const hit = props.items.findIndex((i) => i.title.toLowerCase().startsWith(typed.toLowerCase()));
  if (hit < 0) return;
  show();
  active.value = hit;
}
function key(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const last = props.items.length - 1;
  const move: Record<string, number> = { ArrowDown: Math.min(last, active.value + 1), ArrowUp: Math.max(0, active.value - 1), Home: 0, End: last };
  if (e.key in move) {
    e.preventDefault();
    if (open.value) active.value = move[e.key]!;
    else show();
  } else if (e.key === 'Enter' || (e.key === ' ' && !typed)) {
    e.preventDefault();
    if (open.value) pick(active.value);
    else show();
  } else if (e.key === 'Escape' && open.value) {
    e.stopPropagation(); // closes the list only, not a dialog around it
    hide();
  } else if (e.key === 'Tab') hide();
  else if (e.key.length === 1) {
    e.preventDefault();
    type(e.key);
    setTimeout(() => Date.now() - typedAt >= 700 && (typed = ''), 720);
  }
}
const outside = (e: Event) => !root.value?.contains(e.target as Node) && hide();
watch(open, (o) => (o ? document.addEventListener('pointerdown', outside) : document.removeEventListener('pointerdown', outside)));
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside));
watch([open, active], async () => {
  if (!open.value) return;
  await nextTick();
  const box = list.value;
  const el = box?.children[active.value] as HTMLElement | undefined;
  if (!box || !el) return;
  // Scrolls the list only; scrollIntoView would move the page too.
  if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop - 6;
  else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight + 6;
});
</script>

<template>
  <div ref="root" class="sel" :class="{ open }">
    <button
      :id="uid"
      type="button"
      role="combobox"
      class="ot-input trigger"
      aria-haspopup="listbox"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="`${uid}-list`"
      :aria-activedescendant="open ? `${uid}-${active}` : undefined"
      :disabled="disabled"
      @click="open ? hide() : show()"
      @keydown="key"
      @blur="hide"
    >
      <span class="val">{{ current }}</span>
      <v-icon icon="mdi-chevron-down" size="20" class="chev" aria-hidden="true" />
    </button>
    <Transition name="pop">
      <ul v-show="open" :id="`${uid}-list`" ref="list" role="listbox" class="list" :class="{ up }" @mousedown.prevent>
        <li
          v-for="(i, k) in items"
          :id="`${uid}-${k}`"
          :key="String(i.value)"
          role="option"
          :aria-selected="k === selected"
          :class="{ on: k === selected, active: k === active }"
          @mousemove="active = k"
          @click="pick(k)"
        >
          <span>{{ i.title }}</span>
          <v-icon v-if="k === selected" icon="mdi-check" size="18" aria-hidden="true" />
        </li>
      </ul>
    </Transition>
  </div>
</template>

<style scoped>
.sel {
  position: relative;
  width: 100%;
  min-width: 0;
}
.trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 10px 0 14px;
  text-align: left;
  cursor: pointer;
}
.open .trigger {
  border-color: var(--ot-accent);
  box-shadow: 0 0 0 3px var(--ot-accent-tint);
}
.val {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chev {
  flex: none;
  color: var(--ot-muted);
  transition: transform var(--ot-transition);
}
.open .chev {
  transform: rotate(180deg);
  color: var(--ot-accent-strong);
}
.list {
  position: absolute;
  z-index: 60;
  top: calc(100% + 6px);
  left: 0;
  min-width: 100%;
  width: max-content;
  max-width: min(420px, calc(100vw - 32px));
  max-height: 320px;
  overflow-y: auto;
  margin: 0;
  padding: 6px;
  list-style: none;
  border: 1px solid var(--ot-border);
  border-radius: var(--ot-radius-card);
  background: var(--ot-surface);
  box-shadow: var(--ot-shadow-pop);
}
.list.up {
  top: auto;
  bottom: calc(100% + 6px);
}
.list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 42px;
  padding: 8px 12px;
  border-radius: var(--ot-radius-control);
  font-size: var(--ot-fs-base);
  line-height: 1.35;
  color: var(--ot-text-2);
  cursor: pointer;
}
.list li.active {
  background: var(--ot-deep);
  color: var(--ot-text);
}
.list li.on {
  color: var(--ot-accent-strong);
  font-weight: 600;
}
.list li.on.active {
  background: var(--ot-accent-tint);
}
.pop-enter-active,
.pop-leave-active {
  transition: opacity 0.14s ease, transform 0.14s ease;
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
@media (prefers-reduced-motion: reduce) {
  .pop-enter-active,
  .pop-leave-active,
  .chev {
    transition: none;
  }
}
</style>
