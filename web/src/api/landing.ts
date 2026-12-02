// API: landing content (banners, texts, footer, partner logos).
import { getPublic } from './client';
import type { Landing } from '@/types';

/** fresh: skip the CDN copy (cached a few minutes), right after an admin saved the landing page. */
export const landing = (fresh = false) => getPublic<Landing>('/landing', undefined, fresh);
