// Landing CMS.
//   GET    /admin/banners
//   POST   /admin/banners            { imageUrl, linkUrl?, altText?, isActive? }
//   PATCH  /admin/banners/:id
//   DELETE /admin/banners/:id
//   PUT    /admin/banners/order      { ids }
//   GET    /admin/landing            (all sections, "bank" excluded)
//   PUT    /admin/landing            { sections: [{ key, content, isVisible, order }] }
//                                    section "instructors": { pinnedIds: string[] } (approved instructors only, max 24)
//                                    section "footer": company texts + links [{ platform, label, url, visible }] (max 12)
//   GET    /admin/instructor-options   approved, active instructors (pin on the landing page, course transfer)
import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { AppError } from '../../lib/errors.js';
import { body, httpUrl } from '../../lib/validate.js';
import { writeAudit } from '../../lib/audit.js';
import { MAX_PINNED_INSTRUCTORS } from '../landing/landing.service.js';
import { SETTINGS_KEYS } from '../payments/usdt-wallet.js';

const footerText = z.string().trim().max(300).optional();
/** Platforms and the limit must match web/src/utils/contact.ts. */
const footerContent = z
  .object({
    companyName: footerText,
    address: footerText,
    phone: footerText,
    email: footerText,
    website: footerText,
    links: z
      .array(
        z.object({
          platform: z.enum(['facebook', 'line', 'instagram', 'youtube', 'tiktok', 'x', 'linkedin', 'whatsapp', 'telegram', 'other']),
          label: z.string().trim().max(60).default(''),
          url: httpUrl.pipe(z.string().max(500)),
          visible: z.boolean().default(true),
        }),
      )
      .max(12, 'Add up to 12 contact links')
      .optional(),
  })
  .passthrough();

export const landingAdminRouter = Router();

const banner = z.object({
  imageUrl: httpUrl,
  linkUrl: z.string().max(500).regex(/^(https?:|[/]|#|$)/i, 'Use a link that starts with https:// or /').nullable().optional(),
  altText: z.string().max(200).nullable().optional(),
  isActive: z.boolean().default(true),
});

landingAdminRouter.get('/banners', h(async (_req, res) => res.json(await prisma.banner.findMany({ orderBy: { order: 'asc' } }))));

landingAdminRouter.post(
  '/banners',
  h(async (req, res) => {
    const input = body(req, banner);
    const last = await prisma.banner.findFirst({ orderBy: { order: 'desc' } });
    const b = await prisma.banner.create({ data: { ...input, order: (last?.order ?? 0) + 1 } });
    await writeAudit(req.user!.id, 'banner.create', 'Banner', b.id, input);
    res.status(201).json(b);
  }),
);

landingAdminRouter.put(
  '/banners/order',
  h(async (req, res) => {
    const { ids } = body(req, z.object({ ids: z.array(z.string()).min(1) }));
    await prisma.$transaction(ids.map((id, i) => prisma.banner.update({ where: { id }, data: { order: i + 1 } })));
    await writeAudit(req.user!.id, 'banner.reorder', 'Banner', null, { ids });
    res.json(await prisma.banner.findMany({ orderBy: { order: 'asc' } }));
  }),
);

landingAdminRouter.patch(
  '/banners/:id',
  h(async (req, res) => {
    const input = body(req, banner.partial());
    const b = await prisma.banner.update({ where: { id: req.params.id }, data: input }).catch(() => {
      throw new AppError('NOT_FOUND', 404);
    });
    await writeAudit(req.user!.id, 'banner.update', 'Banner', b.id, input);
    res.json(b);
  }),
);

landingAdminRouter.delete(
  '/banners/:id',
  h(async (req, res) => {
    await prisma.banner.delete({ where: { id: req.params.id } }).catch(() => {
      throw new AppError('NOT_FOUND', 404);
    });
    await writeAudit(req.user!.id, 'banner.delete', 'Banner', req.params.id);
    res.json({ ok: true });
  }),
);

const approvedInstructor = { role: 'INSTRUCTOR', status: 'ACTIVE', instructorProfile: { status: 'APPROVED' } } satisfies Prisma.UserWhereInput;

landingAdminRouter.get(
  '/instructor-options',
  h(async (_req, res) =>
    res.json(
      (
        await prisma.user.findMany({
          where: approvedInstructor,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          select: { id: true, name: true, avatarUrl: true, instructorProfile: { select: { headline: true } } },
        })
      ).map((u) => ({ id: u.id, name: u.name, avatarUrl: u.avatarUrl, headline: u.instructorProfile?.headline ?? null })),
    ),
  ),
);

landingAdminRouter.get(
  '/landing',
  h(async (_req, res) => res.json(await prisma.landingSection.findMany({ where: { key: { notIn: SETTINGS_KEYS } }, orderBy: { order: 'asc' } }))),
);

landingAdminRouter.put(
  '/landing',
  h(async (req, res) => {
    const { sections } = body(
      req,
      z.object({
        sections: z.array(
          z.object({
            key: z.string().regex(/^[a-z0-9_-]{1,40}$/).refine((k) => !SETTINGS_KEYS.includes(k), 'Use the Settings page'),
            content: z.record(z.unknown()),
            isVisible: z.boolean().default(true),
            order: z.number().int().default(0),
          }),
        ),
      }),
    );
    const pin = sections.find((s) => s.key === 'instructors');
    if (pin) {
      const ids = z.array(z.string()).max(MAX_PINNED_INSTRUCTORS).safeParse(pin.content.pinnedIds ?? []);
      if (!ids.success) throw new AppError('VALIDATION_FAILED', 400, `Pin up to ${MAX_PINNED_INSTRUCTORS} instructors`);
      const unique = [...new Set(ids.data)];
      const found = await prisma.user.count({ where: { ...approvedInstructor, id: { in: unique } } });
      if (found !== unique.length) throw new AppError('VALIDATION_FAILED', 400, 'Only approved instructors can be pinned');
      pin.content = { pinnedIds: unique };
    }
    const footer = sections.find((s) => s.key === 'footer');
    if (footer) footer.content = footerContent.parse(footer.content);
    await prisma.$transaction(
      sections.map((s) =>
        prisma.landingSection.upsert({
          where: { key: s.key },
          create: { key: s.key, content: s.content as Prisma.InputJsonValue, isVisible: s.isVisible, order: s.order },
          update: { content: s.content as Prisma.InputJsonValue, isVisible: s.isVisible, order: s.order },
        }),
      ),
    );
    await writeAudit(req.user!.id, 'landing.update', 'LandingSection', null, { keys: sections.map((s) => s.key) });
    res.json(await prisma.landingSection.findMany({ where: { key: { notIn: SETTINGS_KEYS } }, orderBy: { order: 'asc' } }));
  }),
);
