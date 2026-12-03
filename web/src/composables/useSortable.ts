// Drag-to-reorder for a list (2026-12-04). One way everywhere: press the grip and drag the row (mouse, pen or finger),
// or focus the grip and press the up / down arrow keys. The list moves on screen while dragging; `commit` runs once,
// on drop, only when the order changed. Rows carry data-sort-row="<index>", grips data-sort-grip="<key>".
import { nextTick, ref, type Ref } from 'vue';

export function useSortable<T>(items: Ref<T[]>, key: (t: T) => string, commit: (list: T[]) => void) {
  const dragKey = ref<string | null>(null);
  let before = '';
  let scrollTimer: ReturnType<typeof setInterval> | undefined;
  let lastY = 0;
  const order = () => items.value.map(key).join('\n');
  const indexOf = (k: string) => items.value.findIndex((t) => key(t) === k);

  function shift(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= items.value.length) return false;
    const next = [...items.value];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it!);
    items.value = next;
    return true;
  }

  function track(x: number, y: number, root: Element | null) {
    if (dragKey.value === null) return;
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-sort-row]');
    if (!row || (root && !root.contains(row))) return;
    const to = Number(row.dataset.sortRow);
    const from = indexOf(dragKey.value);
    if (Number.isNaN(to) || to === from) return;
    // Move past the middle of the next row, so rows of different heights do not jump back and forth.
    const r = row.getBoundingClientRect();
    const mid = r.top + r.height / 2;
    if ((to > from && y > mid) || (to < from && y < mid)) shift(from, to);
  }

  function onPointerDown(e: PointerEvent, item: T) {
    if (e.button !== 0) return;
    e.preventDefault();
    const grip = e.currentTarget as HTMLElement;
    const root = grip.closest('[data-sort-list]');
    dragKey.value = key(item);
    before = order();
    lastY = e.clientY;
    // Near the top or bottom of the window, scroll so long lists can be dragged end to end.
    scrollTimer = setInterval(() => {
      const edge = 60;
      const d = lastY < edge ? -12 : lastY > innerHeight - edge ? 12 : 0;
      if (d) window.scrollBy(0, d);
    }, 16);
    // Listen on the window: when the list re-renders, the dragged row moves in the page and a grip would lose the
    // pointer, so its own events would stop.
    const id = e.pointerId;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      lastY = ev.clientY;
      track(ev.clientX, ev.clientY, root);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      clearInterval(scrollTimer);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      dragKey.value = null;
      if (order() !== before) commit(items.value);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  }

  async function onKeyDown(e: KeyboardEvent, item: T) {
    const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    const k = key(item);
    const i = indexOf(k);
    if (!shift(i, i + d)) return;
    commit(items.value);
    await nextTick();
    document.querySelector<HTMLElement>(`[data-sort-grip="${CSS.escape(k)}"]`)?.focus();
  }

  return { dragKey, onPointerDown, onKeyDown };
}
