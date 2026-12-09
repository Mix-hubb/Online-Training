// Admin dashboard.
//   GET /admin/dashboard?tz  (published courses, learners, sales this month per currency, slips,
//   courses waiting for review, instructor applications waiting, recent orders)
import { Router } from 'express';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { query } from '../../lib/validate.js';
import { reportQuery } from '../revenue/report.service.js';

export const dashboardRouter = Router();

/**
 * Paid orders of this calendar month in the admin's time zone, per currency. A second payment of the same learner for
 * the same course is left out: it goes back to the learner (lib/order-paid.ts).
 */
const salesThisMonth = (tz: string) => prisma.$queryRaw<{ currency: string; amountMinor: bigint; orders: number }[]>`
  SELECT o."currency", SUM(o."amountMinor") AS "amountMinor", COUNT(*)::int AS "orders"
  FROM "Order" o
  WHERE o."status" = 'PAID'
    AND o."paidAt" >= (date_trunc('month', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz}) AT TIME ZONE 'UTC'
    AND NOT EXISTS (
      SELECT 1 FROM "Order" e
      WHERE e."userId" = o."userId" AND e."courseId" = o."courseId" AND e."status" = 'PAID'
        AND (e."paidAt", e."id") < (o."paidAt", o."id"))
  GROUP BY 1
  ORDER BY 1`;

dashboardRouter.get(
  '/dashboard',
  h(async (req, res) => {
    const { tz = 'UTC' } = query(req, reportQuery.pick({ tz: true }));
    const [published, drafts, learners, enrollments, sales, coursesWaiting, slips, openSupport, instructorsWaiting, recent, reviewsWaiting] = await Promise.all([
      prisma.course.count({ where: { status: 'PUBLISHED' } }),
      prisma.course.count({ where: { status: 'DRAFT' } }),
      prisma.user.count({ where: { role: 'USER' } }),
      prisma.enrollment.count({ where: { suspendedAt: null } }),
      salesThisMonth(tz),
      prisma.course.count({ where: { status: 'IN_REVIEW' } }),
      prisma.paymentSlip.count({ where: { status: 'PENDING' } }),
      prisma.supportThread.count({ where: { type: 'SUPPORT', status: 'OPEN' } }),
      prisma.instructorProfile.count({ where: { status: 'PENDING' } }),
      prisma.order.findMany({
        where: { status: 'PAID' },
        orderBy: { paidAt: 'desc' },
        take: 10,
        include: { user: { select: { name: true, email: true } }, course: { select: { title: true } } },
      }),
      prisma.courseReview.count({ where: { status: 'PENDING' } }),
    ]);
    res.json({
      publishedCourses: published,
      draftCourses: drafts,
      learners,
      enrollments,
      salesThisMonth: sales.map((s) => ({ currency: s.currency, amountMinor: Number(s.amountMinor), orders: s.orders })),
      coursesWaiting,
      slipsWaiting: slips,
      openSupport,
      instructorsWaiting,
      reviewsWaiting,
      recentOrders: recent.map((o) => ({
        id: o.id,
        paidAt: o.paidAt,
        status: o.status,
        amountMinor: o.amountMinor,
        currency: o.currency,
        method: o.method,
        user: o.user,
        course: o.course.title,
      })),
    });
  }),
);
