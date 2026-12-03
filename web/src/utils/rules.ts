// Form rules for accounts. Must match api/src/lib/validate.ts, which has the last word.
const EMAIL = /^(?!\.)(?!.*\.\.)(?!.*\.@)[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/i;

export const required = (v: string) => !!v?.trim() || 'Required';
/** Personal and company addresses, for example name@company.co.th. */
export const email = (v: string) => EMAIL.test(v?.trim() ?? '') || 'Enter a valid email, for example name@company.com';
export const personName = (v: string) => {
  const n = v?.trim() ?? '';
  if (n.length < 2 || !/\p{L}/u.test(n)) return 'Enter your full name';
  return /^[\p{L}\p{M}\p{N}\s.,'’()-]+$/u.test(n) || "Use only letters, numbers, spaces and . , ' -";
};

export interface PasswordCheck {
  text: string;
  ok: boolean;
}
export function passwordChecks(pw: string, who: { email?: string; name?: string } = {}): PasswordCheck[] {
  const low = pw.toLowerCase();
  const personal = [who.email?.split('@')[0] ?? '', ...(who.name ?? '').split(/\s+/)].map((s) => s.toLowerCase()).filter((s) => s.length >= 4);
  return [
    { text: '8+ characters', ok: pw.length >= 8 && new TextEncoder().encode(pw).length <= 72 },
    { text: 'A–Z and a–z letters', ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
    { text: 'A number', ok: /\d/.test(pw) },
    { text: 'A symbol (! or -)', ok: /[^A-Za-z0-9\s]/.test(pw) },
    { text: 'No spaces, and not your name or email', ok: !!pw && !/\s/.test(pw) && !personal.some((s) => low.includes(s)) },
  ];
}
export const passwordOk = (pw: string, who?: { email?: string; name?: string }) => passwordChecks(pw, who).every((c) => c.ok);
