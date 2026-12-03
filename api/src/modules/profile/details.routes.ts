// More about the person or company behind an account (2026-12-03).
//   GET /me/learner-profile   -> { profile | null }   any signed-in user, their own
//   PUT /me/learner-profile   every field optional
//   GET /me/partner-company   -> { company | null }   PARTNER: their own company, without the admin-only fields
//   PUT /me/partner-company   legalName required; the contract and the internal note cannot be changed here
//   Admins read the company and write only the contract and the internal note: GET /admin/partners/:id/company,
//   PUT /admin/partners/:id/contract (partners.routes.ts). Learners: GET /admin/users/:id (users.routes.ts).
// The audit log records which company fields changed, never the values.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { AppError } from '../../lib/errors.js';
import { writeAudit } from '../../lib/audit.js';
import { body, email } from '../../lib/validate.js';
import { requireAuth } from '../../middleware/auth.js';

export const detailsRouter = Router();

/** Empty text is stored as null. */
const orNull = <T extends z.ZodTypeAny>(inner: T) => z.preprocess((v) => (typeof v === 'string' && !v.trim() ? null : v), inner.nullable().default(null));
const text = (max: number) => orNull(z.string().trim().max(max));
const oneOf = <const T extends readonly [string, ...string[]]>(values: T) => orNull(z.enum(values));
const phone = orNull(z.string().trim().regex(/^\+?[0-9][0-9 ()-]{5,24}$/, 'Enter a phone number with digits only, for example +66 2 123 4567'));
const country = orNull(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'Choose the country'));
const day = orNull(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date').refine((d) => !Number.isNaN(Date.parse(d)), 'Choose a date'));

const INDUSTRIES = ['MINING', 'OIL_GAS', 'ENERGY', 'CONSTRUCTION', 'MANUFACTURING', 'TECHNOLOGY', 'FINANCE', 'EDUCATION', 'GOVERNMENT', 'CONSULTING', 'OTHER'] as const;

export const learnerInput = z.object({
  phone,
  birthYear: z.preprocess(
    (v) => (v === '' || v === null ? null : typeof v === 'string' ? Number(v) : v),
    z
      .number({ invalid_type_error: 'Enter the year of birth, for example 1990' })
      .int()
      .min(1900, 'Enter the year of birth, for example 1990')
      .refine((y) => y <= new Date().getFullYear() - 5, 'Enter the year of birth, for example 1990')
      .nullable()
      .default(null),
  ),
  country,
  city: text(100),
  occupation: oneOf(['EMPLOYED', 'SELF_EMPLOYED', 'STUDENT', 'LOOKING', 'RETIRED', 'OTHER']),
  jobTitle: text(120),
  company: text(150),
  industry: oneOf(INDUSTRIES),
  experience: oneOf(['NONE', 'UNDER_2', 'FROM_2_TO_5', 'FROM_6_TO_10', 'OVER_10']),
  education: oneOf(['SECONDARY', 'VOCATIONAL', 'BACHELOR', 'MASTER', 'DOCTORATE', 'OTHER']),
  fieldOfStudy: text(120),
  licenseNo: text(60),
  goals: text(1000),
  heardFrom: oneOf(['SEARCH', 'SOCIAL', 'FRIEND', 'EMPLOYER', 'EVENT', 'OTHER']),
});

const companyFields = z.object({
  legalName: z.string().trim().min(2, 'Enter the registered company name').max(200),
  tradingName: text(200),
  businessType: oneOf(['LIMITED', 'PUBLIC_LIMITED', 'PARTNERSHIP', 'SOLE', 'STATE', 'NON_PROFIT', 'OTHER']),
  industry: oneOf(INDUSTRIES),
  companySize: oneOf(['UP_TO_10', 'FROM_11_TO_50', 'FROM_51_TO_200', 'FROM_201_TO_1000', 'OVER_1000']),
  registrationNo: text(50),
  taxId: orNull(z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9 ./-]{3,29}$/, 'Use letters, digits, spaces and dashes in the tax ID')),
  taxBranch: text(50),
  country,
  registeredAddress: text(500),
  mailingAddress: text(500),
  contactName: text(120),
  contactPosition: text(120),
  contactEmail: orNull(email),
  contactPhone: phone,
  billingName: text(120),
  billingEmail: orNull(email),
  billingPhone: phone,
  signatoryName: text(120),
  signatoryPosition: text(120),
});
const contractFields = z.object({ contractNo: text(80), contractStart: day, contractEnd: day, internalNote: text(2000) });
export const contractInput = contractFields.refine((c) => !c.contractStart || !c.contractEnd || c.contractStart <= c.contractEnd, { path: ['contractEnd'], message: 'The contract ends before it starts' });

export async function companyOf(partnerId: string, admin: boolean) {
  const c = await prisma.partnerCompany.findUnique({ where: { partnerId } });
  if (!c || admin) return c;
  const { contractNo: _n, contractStart: _s, contractEnd: _e, internalNote: _i, ...own } = c;
  return own;
}

export async function saveCompany(actorId: string, partnerId: string, input: z.infer<typeof companyFields> | z.infer<typeof contractFields>) {
  await prisma.$transaction(async (tx) => {
    const before = (await tx.partnerCompany.findUnique({ where: { partnerId } })) as Record<string, unknown> | null;
    // A contract can come before the partner has filled in the company: the partner's name stands in until then.
    const { name } = await tx.partner.findUniqueOrThrow({ where: { id: partnerId }, select: { name: true } });
    await tx.partnerCompany.upsert({ where: { partnerId }, create: { partnerId, legalName: name, ...input }, update: input });
    const changed = Object.entries(input).filter(([k, v]) => (before?.[k] ?? null) !== (v ?? null)).map(([k]) => k);
    if (changed.length) await writeAudit(actorId, 'partner.company_update', 'Partner', partnerId, { changed }, tx);
  });
}

detailsRouter.get(
  '/me/learner-profile',
  requireAuth,
  h(async (req, res) => res.json({ profile: await prisma.learnerProfile.findUnique({ where: { userId: req.user!.id } }) })),
);

detailsRouter.put(
  '/me/learner-profile',
  requireAuth,
  h(async (req, res) => {
    const input = body(req, learnerInput);
    const userId = req.user!.id;
    res.json({ profile: await prisma.learnerProfile.upsert({ where: { userId }, create: { userId, ...input }, update: input }) });
  }),
);

async function ownPartnerId(user: { id: string; role: string }) {
  const p = user.role === 'PARTNER' ? await prisma.partner.findUnique({ where: { userId: user.id }, select: { id: true } }) : null;
  if (!p) throw new AppError('NOT_A_PARTNER', 403);
  return p.id;
}

detailsRouter.get('/me/partner-company', requireAuth, h(async (req, res) => res.json({ company: await companyOf(await ownPartnerId(req.user!), false) })));

detailsRouter.put(
  '/me/partner-company',
  requireAuth,
  h(async (req, res) => {
    const input = body(req, companyFields);
    const id = await ownPartnerId(req.user!);
    await saveCompany(req.user!.id, id, input);
    res.json({ company: await companyOf(id, false) });
  }),
);
