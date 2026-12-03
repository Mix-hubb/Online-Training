// Cookie consent, kept in a first-party cookie for 180 days. Necessary cookies always run; anything else must ask
// allows('analytics') first. Raise VERSION when a new kind of cookie is added, so everyone is asked again.
import { ref } from 'vue';

export interface Consent {
  v: number;
  analytics: boolean;
}
const NAME = 'ot_consent';
const VERSION = 1;
const MAX_AGE = 180 * 24 * 3600;

function read(): Consent | null {
  try {
    const raw = document.cookie.split('; ').find((c) => c.startsWith(`${NAME}=`));
    const c = raw ? (JSON.parse(decodeURIComponent(raw.slice(NAME.length + 1))) as Consent) : null;
    return c?.v === VERSION ? { v: VERSION, analytics: c.analytics === true } : null;
  } catch {
    return null;
  }
}

const consent = ref<Consent | null>(read());
/** The banner is open: no answer yet, or the visitor came back to change it. */
const open = ref(!consent.value);

export function useConsent() {
  function save(analytics: boolean) {
    consent.value = { v: VERSION, analytics };
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${NAME}=${encodeURIComponent(JSON.stringify(consent.value))}; Max-Age=${MAX_AGE}; Path=/; SameSite=Lax${secure}`;
    open.value = false;
  }
  return {
    consent,
    open,
    save,
    openSettings: () => (open.value = true),
    close: () => (open.value = false),
    allows: (kind: 'analytics') => consent.value?.[kind] === true,
  };
}
