// API: admin dashboard.
import { TZ } from '@/utils/period';
import { get } from '../client';

export interface Dashboard {
  publishedCourses: number;
  draftCourses: number;
  learners: number;
  enrollments: number;
  salesThisMonth: { currency: string; amountMinor: number; orders: number }[];
  /** Courses sent for review, waiting for an admin to approve (2026-12-03). */
  coursesWaiting: number;
  slipsWaiting: number;
  reviewsWaiting: number;
  openSupport: number;
  /** Instructor applications waiting for approval (2026-12-02). */
  instructorsWaiting: number;
  recentOrders: { id: string; paidAt: string; status: string; amountMinor: number; currency: string; method: string | null; user: { name: string; email: string }; course: string }[];
}
export const dashboard = () => get<Dashboard>('/admin/dashboard', { tz: TZ });
