// Counts what was really watched, in order (spec section 4). `furthest` is how far the learner has played the lesson
// without gaps: playing moves it, skipping ahead is undone, and watching a part again does not count twice.
// Sent about every 10 s while the video plays; the server caps it by the real time that passed, and what it did not
// accept yet goes with the next report. A finished lesson can be moved through freely.
import { onBeforeUnmount, ref, type Ref } from 'vue';
import * as learningApi from '@/api/learning';

/** Browsers land a little off when they seek or resume. */
const SLACK_SEC = 1.5;
/** Fastest speed that counts (MAX_RATE in api progress.service.ts). */
const MAX_RATE = 2;

export interface LessonWatch {
  id: string;
  watchedSec: number;
  completed: boolean;
}

export function useProgressReporter(
  video: Ref<HTMLVideoElement | null>,
  onUpdate: (r: { watchedSec: number; completed: boolean }, lessonId: string) => void,
  onSkipBlocked: () => void,
) {
  let lessonId: string | null = null;
  let furthest = 0;
  let saved = 0;
  let free = false;
  let lastTime = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  const sending = ref(false);

  function hold(el: HTMLVideoElement) {
    if (free || el.currentTime <= furthest + SLACK_SEC) return false;
    el.currentTime = furthest;
    lastTime = furthest;
    return true;
  }
  function onTime() {
    const el = video.value;
    if (!el || el.seeking) return;
    const d = el.currentTime - lastTime;
    const played = d > 0 && d < 2 * Math.max(1, el.playbackRate) + 1 && lastTime <= furthest + SLACK_SEC;
    if (played) furthest = Math.max(furthest, el.currentTime);
    else if (hold(el)) return;
    lastTime = el.currentTime;
  }
  function onSeeking() {
    const el = video.value;
    if (!el) return;
    if (hold(el)) onSkipBlocked();
    else lastTime = el.currentTime;
  }
  function onRate() {
    if (video.value && video.value.playbackRate > MAX_RATE) video.value.playbackRate = MAX_RATE;
  }

  async function flush(force = false) {
    const el = video.value;
    if (!lessonId || !el || (sending.value && !force)) return;
    const id = lessonId;
    const reached = Math.floor(furthest);
    if (reached <= saved && el.paused && !force) return;
    sending.value = true;
    try {
      const r = await learningApi.progress(id, Math.floor(lastTime), reached);
      if (lessonId === id) {
        saved = r.watchedSec;
        free = free || r.completed;
      }
      onUpdate(r, id);
    } catch {
      // Offline or a server restart: `furthest` is kept and goes with the next report.
    } finally {
      sending.value = false;
    }
  }
  const flushNow = () => void flush();

  const events = { timeupdate: onTime, seeking: onSeeking, ratechange: onRate, pause: flushNow, ended: flushNow } as const;

  function attach(lesson: LessonWatch) {
    stop();
    lessonId = lesson.id;
    furthest = saved = lesson.watchedSec;
    free = lesson.completed;
    lastTime = video.value?.currentTime ?? 0;
    for (const [name, fn] of Object.entries(events)) video.value?.addEventListener(name, fn);
    timer = setInterval(flushNow, 10_000);
  }

  /** Saves the last seconds and stops watching this lesson (call it before the player loads another video). */
  function stop() {
    if (!lessonId) return;
    void flush(true);
    lessonId = null;
    if (timer) clearInterval(timer);
    timer = null;
    for (const [name, fn] of Object.entries(events)) video.value?.removeEventListener(name, fn);
  }

  onBeforeUnmount(stop);

  return { attach, stop };
}
