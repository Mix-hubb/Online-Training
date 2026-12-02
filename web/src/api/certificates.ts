// API: certificates.
import { download, get, getPublic, PUBLIC_API_BASE } from './client';
import type { CertificateVerify } from '@/types';

export const verify = (number: string) => getPublic<CertificateVerify>(`/certificates/${number}`);
/** Picture of the real certificate (public, through the CDN). */
export const imageUrl = (number: string) => `${PUBLIC_API_BASE}/certificates/${encodeURIComponent(number)}/image`;
export const mine = () => get<{ id: string; number: string; issuedAt: string; course: { title: string; slug: string } }[]>('/me/certificates');
export const downloadPdf = (id: string, number: string) => download(`/me/certificates/${id}/pdf`, `${number}.pdf`);
