// API: public catalog.
import { get, getPublic } from './client';
import type { CourseCard, CourseDetail, Paged, Taxon } from '@/types';

export interface CourseQuery {
  q?: string;
  category?: string;
  level?: string;
  price?: 'free' | 'paid' | '';
  tag?: string;
  page?: number;
  pageSize?: number;
}
export const listCourses = (q: CourseQuery) => getPublic<Paged<CourseCard>>('/courses', { ...q });
// Public answers are cached by the CDN for a few minutes (api lib/cache.ts). Signed-in visitors read the
// uncached /viewer version, which adds their enrolment and lets staff preview drafts.
export const getCourse = (slug: string, signedIn: boolean) =>
  signedIn ? get<CourseDetail>(`/courses/${slug}/viewer`) : getPublic<CourseDetail>(`/courses/${slug}`);
export const introVideo = (slug: string) => getPublic<{ url: string }>(`/courses/${slug}/intro`);
/** fresh: skip the CDN copy, e.g. in the course editor right after an admin added a category. */
export const categories = (fresh = false) => getPublic<Taxon[]>('/categories', undefined, fresh);
export const tags = (fresh = false) => getPublic<Taxon[]>('/tags', undefined, fresh);
