// API: landing content (banners, texts, footer, partner logos).
import { getPublic } from './client';
import type { Landing } from '@/types';

export const landing = () => getPublic<Landing>('/landing');
