// Issue certificate (one per enrollment). Number format OT-<year>-<5 random>-<5 random> (2026-12-07): random, so nobody
// can step through numbers to find other people's certificates. Older certificates keep their sequential numbers.
import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma, type Tx } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { config } from '../../config.js';
import type { CertificatePdfInput } from './certificate-pdf.js';

// Crockford base32: no I, L, O or U, so a number read off paper is not mistyped.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const chunk = () => Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** A new random number, e.g. OT-2026-7K3MQ-9XD2P (50 random bits). */
export function randomCertNumber(year = new Date().getFullYear()) {
  return `OT-${year}-${chunk()}-${chunk()}`;
}

export async function issueCertificate(tx: Tx, enrollmentId: string, attemptId: string) {
  const existing = await tx.certificate.findUnique({ where: { enrollmentId } });
  if (existing) return existing;
  // A clash is practically impossible, but check rather than fail the whole grading transaction.
  for (let i = 0; i < 5; i++) {
    const number = randomCertNumber();
    if (await tx.certificate.findUnique({ where: { number }, select: { id: true } })) continue;
    return tx.certificate.create({ data: { number, enrollmentId, attemptId } });
  }
  throw new AppError('INTERNAL', 500, 'Could not make a certificate number. Try again.');
}

export async function verifyCertificate(number: string) {
  const c = await prisma.certificate.findUnique({
    where: { number },
    include: { enrollment: { include: { user: { select: { name: true } }, course: { select: { title: true, slug: true } } } } },
  });
  if (!c || c.enrollment.suspendedAt) throw new AppError('NOT_FOUND', 404);
  return {
    number: c.number,
    name: c.enrollment.user.name,
    course: c.enrollment.course.title,
    courseSlug: c.enrollment.course.slug,
    issuedAt: c.issuedAt,
    valid: true,
  };
}

/** Everything printed on a certificate. viewer: only its owner or an admin (PDF); without it: anyone (public picture). */
export async function loadForPrint(where: { id: string } | { number: string }, viewer?: { id: string; role: string }): Promise<CertificatePdfInput> {
  const c = await prisma.certificate.findUnique({
    where,
    include: { enrollment: { include: { user: { select: { name: true } }, course: { select: { title: true } } } } },
  });
  if (!c || c.enrollment.suspendedAt || (viewer && viewer.role !== 'ADMIN' && c.enrollment.userId !== viewer.id)) throw new AppError('NOT_FOUND', 404);
  const template =
    (await prisma.certificateTemplate.findUnique({ where: { id: 1 } })) ??
    (await prisma.certificateTemplate.create({ data: { id: 1 } }));
  return {
    number: c.number,
    learnerName: c.enrollment.user.name,
    courseTitle: c.enrollment.course.title,
    issuedAt: c.issuedAt,
    verifyUrl: `${config.WEB_URL}/certificates/${c.number}`,
    template,
  };
}

export type { Prisma };
