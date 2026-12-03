// API: learner details, partner company details.
import { get, put } from './client';
import type { Details } from '@/utils/details';

export const learner = () => get<{ profile: Details | null }>('/me/learner-profile').then((r) => r.profile);
export const saveLearner = (d: Details) => put<{ profile: Details }>('/me/learner-profile', d).then((r) => r.profile);
export const myCompany = () => get<{ company: Details | null }>('/me/partner-company').then((r) => r.company);
export const saveMyCompany = (d: Details) => put<{ company: Details }>('/me/partner-company', d).then((r) => r.company);
export const partnerCompany = (id: string) => get<{ company: Details | null }>(`/admin/partners/${id}/company`).then((r) => r.company);
export const savePartnerContract = (id: string, d: Details) => put<{ company: Details }>(`/admin/partners/${id}/contract`, d).then((r) => r.company);
