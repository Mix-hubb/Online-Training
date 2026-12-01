// API: certificates.
import { API_BASE, download, get } from './client';
import type { CertificateVerify } from '@/types';

export const verify = (number: string) => get<CertificateVerify>(`/certificates/${number}`);
/** Public certificate PDF (shown on the verify page; anyone with the number can open it). */
export const publicPdfUrl = (number: string) => `${API_BASE}/certificates/${encodeURIComponent(number)}/pdf`;
export const mine = () => get<{ id: string; number: string; issuedAt: string; course: { title: string; slug: string } }[]>('/me/certificates');
export const downloadPdf = (id: string, number: string) => download(`/me/certificates/${id}/pdf`, `${number}.pdf`);
