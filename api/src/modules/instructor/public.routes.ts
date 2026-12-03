// Public instructor directory (2026-11-27). No sign-in needed. Only APPROVED instructors are listed.
//   GET /instructors?q&page          profile cards: name, avatar, headline, expertise, published course count, rating over all their courses.
//                                    Instructors pinned on the landing page come first (pin order), then the rest by name.
//   GET /instructors/:id             profile, the documents the instructor marked public (signed URLs),
//                                    PUBLISHED courses they own or co-teach
// Never returns email, phone, private documents or revenue share.
import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { cachePublic } from '../../lib/cache.js';
import { AppError } from '../../lib/errors.js';
import { paged } from '../../lib/pagination.js';
import { cardInclude, catalogOrder, courseCards } from '../catalog/catalog.service.js';
import { instructorRatings } from '../reviews/reviews.service.js';
import { docView } from './profile.service.js';
import { pinnedInstructorIds } from '../landing/landing.service.js';

/** Longer than the CDN may keep the page (30 s). */
const PUBLIC_DOC_TTL = 3600;

export const publicInstructorsRouter = Router();

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(24),
});

const publishedTaught = (userId?: string): Prisma.CourseWhereInput => ({
  status: 'PUBLISHED',
  instructors: userId ? { some: { userId } } : undefined,
});

publicInstructorsRouter.get(
  '/instructors',
  cachePublic,
  h(async (req, res) => {
    const q = listQuery.parse(req.query);
    const where: Prisma.UserWhereInput = {
      role: 'INSTRUCTOR',
      status: 'ACTIVE',
      instructorProfile: { status: 'APPROVED' },
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { instructorProfile: { headline: { contains: q.q, mode: 'insensitive' } } },
              { instructorProfile: { expertise: { has: q.q } } },
            ],
          }
        : {}),
    };
    const select = {
      id: true,
      name: true,
      avatarUrl: true,
      instructorProfile: { select: { headline: true, expertise: true } },
      _count: { select: { teaches: { where: { course: { status: 'PUBLISHED' as const } } } } },
    } satisfies Prisma.UserSelect;
    const pins = await pinnedInstructorIds();
    const [pinnedRows, total] = await Promise.all([
      pins.length ? prisma.user.findMany({ where: { AND: [where, { id: { in: pins } }] }, select }) : Promise.resolve([]),
      prisma.user.count({ where }),
    ]);
    pinnedRows.sort((a, b) => pins.indexOf(a.id) - pins.indexOf(b.id));
    // Page through the pinned list first, then the others by name.
    const offset = (q.page - 1) * q.pageSize;
    const head = pinnedRows.slice(offset, offset + q.pageSize);
    const take = q.pageSize - head.length;
    const rest = take
      ? await prisma.user.findMany({
          where: { AND: [where, { id: { notIn: pinnedRows.map((u) => u.id) } }] },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: Math.max(0, offset - pinnedRows.length),
          take,
          select,
        })
      : [];
    const pinnedSet = new Set(pinnedRows.map((u) => u.id));
    const rows = [...head, ...rest];
    const rating = await instructorRatings(rows.map((u) => u.id));
    res.json(
      paged(
        rows.map((u) => ({
          id: u.id,
          name: u.name,
          avatarUrl: u.avatarUrl,
          headline: u.instructorProfile?.headline ?? null,
          expertise: u.instructorProfile?.expertise ?? [],
          courseCount: u._count.teaches,
          rating: rating(u.id),
          pinned: pinnedSet.has(u.id),
        })),
        total,
        q,
      ),
    );
  }),
);

publicInstructorsRouter.get(
  '/instructors/:id',
  cachePublic,
  h(async (req, res) => {
    const u = await prisma.user.findFirst({
      where: { id: req.params.id, role: 'INSTRUCTOR', status: 'ACTIVE', instructorProfile: { status: 'APPROVED' } },
      select: {
        id: true,
        name: true,
        avatarUrl: true,
        instructorProfile: {
          include: { documents: { where: { isPublic: true }, orderBy: { createdAt: 'asc' } } },
        },
      },
    });
    if (!u || !u.instructorProfile) throw new AppError('NOT_FOUND', 404);
    const courses = await prisma.course.findMany({ where: publishedTaught(u.id), include: cardInclude, orderBy: catalogOrder });
    const p = u.instructorProfile;
    const [cards, rating] = await Promise.all([courseCards(courses), instructorRatings([u.id])]);
    res.json({
      id: u.id,
      name: u.name,
      avatarUrl: u.avatarUrl,
      headline: p.headline,
      bio: p.bio,
      expertise: p.expertise,
      approvedAt: p.reviewedAt,
      documents: (await Promise.all(p.documents.map((d) => docView(d, PUBLIC_DOC_TTL)))).map(({ isPublic: _p, sizeBytes: _s, ...d }) => d),
      rating: rating(u.id),
      courses: cards,
    });
  }),
);
