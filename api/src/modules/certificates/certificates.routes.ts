// Certificates.
//   GET /certificates/:number       (public verify: name, course, date, valid)
//   GET /certificates/:number/image (public: the real certificate as a WebP picture)
//   GET /me/certificates            (my certificates)
//   GET /me/certificates/:id/pdf    (owner or admin; generated on request)
import { Router } from 'express';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { cachePublic, PUBLIC_CACHE } from '../../lib/cache.js';
import { requireAuth } from '../../middleware/auth.js';
import { loadForPrint, verifyCertificate } from './certificates.service.js';
import { renderCertificatePdf } from './certificate-pdf.js';
import { certificateImage } from './certificate-image.js';

export const certificatesRouter = Router();

certificatesRouter.get('/certificates/:number', cachePublic, h(async (req, res) => res.json(await verifyCertificate(req.params.number))));

certificatesRouter.get(
  '/certificates/:number/image',
  h(async (req, res) => {
    const image = await certificateImage(await loadForPrint({ number: req.params.number }));
    res.setHeader('Cache-Control', PUBLIC_CACHE);
    res.type('image/webp').send(image);
  }),
);

certificatesRouter.get(
  '/me/certificates',
  requireAuth,
  h(async (req, res) => {
    const rows = await prisma.certificate.findMany({
      where: { enrollment: { userId: req.user!.id, suspendedAt: null } },
      orderBy: { issuedAt: 'desc' },
      include: { enrollment: { include: { course: { select: { title: true, slug: true } } } } },
    });
    res.json(rows.map((c) => ({ id: c.id, number: c.number, issuedAt: c.issuedAt, course: c.enrollment.course })));
  }),
);

certificatesRouter.get(
  '/me/certificates/:id/pdf',
  requireAuth,
  h(async (req, res) => {
    const input = await loadForPrint({ id: req.params.id }, req.user!);
    const pdf = await renderCertificatePdf(input);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${input.number}.pdf"`);
    res.send(Buffer.from(pdf));
  }),
);
