// 2026-12-16: one success pop-up for every save button. Call showSaved() after the save succeeds;
// SaveSuccessOverlay (mounted once in App.vue) plays the check animation in the middle of the screen.
// showSaved() resolves when the pop-up has gone, so a save that leaves the page can
// `await showSaved()` first and the animation plays to the end before the page changes.
import { ref } from 'vue';

export const saveSuccess = ref<{ text: string; detail?: string; at: number } | null>(null);
let waiting: (() => void)[] = [];

export function showSaved(text = 'Saved', detail?: string): Promise<void> {
  saveSuccess.value = { text, detail, at: Date.now() };
  return new Promise((resolve) => waiting.push(resolve));
}

/** Called by the overlay when the animation ends. */
export function hideSaved() {
  saveSuccess.value = null;
  const done = waiting;
  waiting = [];
  done.forEach((resolve) => resolve());
}
