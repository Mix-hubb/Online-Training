// Shared landing data (header/footer/home use the same request).
import { ref } from 'vue';
import * as landingApi from '@/api/landing';
import type { Landing } from '@/types';

const landing = ref<Landing | null>(null);
let pending: Promise<void> | null = null;
let latest = 0;

export function useLanding() {
  /** force: load again straight from the api (not the CDN copy), e.g. after an admin saved changes. */
  function load(force = false) {
    if (landing.value && !force) return Promise.resolve();
    if (pending && !force) return pending;
    const seq = ++latest; // an older request that finishes later must not put the cached copy back
    const req: Promise<void> = landingApi
      .landing(force)
      .then((l) => {
        if (seq === latest) landing.value = l;
      })
      .catch(() => undefined)
      .finally(() => {
        if (pending === req) pending = null;
      });
    pending = req;
    return req;
  }
  return { landing, load };
}
