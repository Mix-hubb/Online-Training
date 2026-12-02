// Public catalog.
//   GET /courses?q&category&level&price&tag&page  (PUBLISHED only)
//   GET /courses/:slug  (PUBLISHED, the same for everyone so a CDN can cache it; viewer is always null)
//   GET /courses/:slug/viewer  (signed in, never cached: adds the viewer's enrolment and pending order;
//                               ARCHIVED only for owners; DRAFT / IN_REVIEW only for admins and the course's instructors)
//   GET /courses/:slug/intro  (signed preview video URL, public)
//   GET /categories
//   GET /tags
import { Router } from 'express';
import { h } from '../../lib/async.js';
import { query } from '../../lib/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import { cachePublic } from '../../lib/cache.js';
import { courseListQuery } from './catalog.schemas.js';
import { courseDetail, listCategories, listCourses, listTags } from './catalog.service.js';
import { prisma } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { video } from '../../providers/video/index.js';

export const catalogRouter = Router();

catalogRouter.get('/courses', cachePublic, h(async (req, res) => res.json(await listCourses(query(req, courseListQuery)))));

catalogRouter.get('/courses/:slug', cachePublic, h(async (req, res) => res.json(await courseDetail(req.params.slug))));
catalogRouter.get('/courses/:slug/viewer', requireAuth, h(async (req, res) => res.json(await courseDetail(req.params.slug, req.user))));

catalogRouter.get(
  '/courses/:slug/intro',
  cachePublic, // the signed URL lives 1 h, longer than the CDN keeps it (5 + 10 min)
  h(async (req, res) => {
    const c = await prisma.course.findUnique({ where: { slug: req.params.slug }, select: { introVideoId: true, status: true } });
    if (!c || c.status !== 'PUBLISHED' || !c.introVideoId) throw new AppError('NOT_FOUND', 404);
    res.json({ url: await video.getSignedPlaybackUrl(c.introVideoId, 3600) });
  }),
);

catalogRouter.get('/categories', cachePublic, h(async (_req, res) => res.json(await listCategories())));
catalogRouter.get('/tags', cachePublic, h(async (_req, res) => res.json(await listTags())));
