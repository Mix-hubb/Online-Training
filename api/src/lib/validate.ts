// Zod helpers: parse body/query; ZodError becomes VALIDATION_FAILED in error-handler.
import type { Request } from 'express';
import { z, type ZodTypeAny } from 'zod';
import { AppError } from './errors.js';

export const body = <T extends ZodTypeAny>(req: Request, schema: T): z.infer<T> => schema.parse(req.body ?? {});
export const query = <T extends ZodTypeAny>(req: Request, schema: T): z.infer<T> => schema.parse(req.query ?? {});

// Any real address: company domains, subdomains, long or new endings (.co.th, .company, .ไทย as xn--...), and every
// character a mailbox name may have (z.email() refuses "&", "/" and xn-- endings). Same pattern in web/src/utils/rules.ts.
const EMAIL = /^(?!\.)(?!.*\.\.)(?!.*\.@)[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
export const email = z.string().trim().toLowerCase().max(200).regex(EMAIL, 'Enter a valid email address');

/** New passwords (sign-up, reset, change). Log in accepts older ones. bcrypt reads only the first 72 bytes. */
export const password = z
  .string()
  .min(8, 'Use at least 8 characters in the password')
  .refine((p) => Buffer.byteLength(p) <= 72, 'Use 72 characters or fewer in the password')
  .refine((p) => /[a-z]/.test(p), 'Add a lowercase letter to the password')
  .refine((p) => /[A-Z]/.test(p), 'Add an uppercase letter to the password')
  .refine((p) => /\d/.test(p), 'Add a number to the password')
  .refine((p) => /[^A-Za-z0-9\s]/.test(p), 'Add a symbol to the password, for example ! or -')
  .refine((p) => !/\s/.test(p), 'Remove the spaces from the password');

/** The password must not contain the person's own name or the first part of their email. */
export function assertNotPersonal(pw: string, who: { email: string; name?: string | null }) {
  const p = pw.toLowerCase();
  const parts = [who.email.split('@')[0]!, ...(who.name ?? '').split(/\s+/)].map((s) => s.toLowerCase()).filter((s) => s.length >= 4);
  if (parts.some((s) => p.includes(s))) throw new AppError('VALIDATION_FAILED', 400, 'Do not use your name or email in the password');
}

/** Shown on certificates and in emails: letters of any language, no links or code. */
export const personName = z
  .string()
  .trim()
  .min(2, 'Enter your full name')
  .max(100)
  .regex(/^[\p{L}\p{M}\p{N}\s.,'’()-]+$/u, 'Use only letters, numbers, spaces and . , \' - in the name')
  .regex(/\p{L}/u, 'Enter your full name');

/** A link shown on the site. Only http(s): z.url() alone also accepts "javascript:" links, which would run in the visitor's page. */
export const httpUrl = z.string().url().refine((u) => /^https?:\/\//i.test(u), 'Use a link that starts with https:// or http://');
