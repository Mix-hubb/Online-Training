// Certificates.
//   GET /certificates/:number       (public verify: name, course, date, valid)
//   GET /certificates/:number/pdf   (public: the certificate PDF, shown on the verify page; inline)
//   GET /me/certificates            (my certificates)
//   GET /me/certificates/:id/pdf    (owner or admin; generated on request; download)
import { Router } from 'express';
import { prisma } from '../../db.js';
import { config } from '../../config.js';
import { h } from '../../lib/async.js';
import { requireAuth } from '../../middleware/auth.js';
import { loadForPdf, loadForPublicPdf, verifyCertificate } from './certificates.service.js';
import { renderCertificatePdf } from './certificate-pdf.js';

export const certificatesRouter = Router();

type Loaded = Awaited<ReturnType<typeof loadForPdf>>;

function renderFor({ cert, template }: Loaded) {
  return renderCertificatePdf({
    number: cert.number,
    learnerName: cert.enrollment.user.name,
    courseTitle: cert.enrollment.course.title,
    issuedAt: cert.issuedAt,
    verifyUrl: `${config.WEB_URL}/certificates/${cert.number}`,
    template,
  });
}

certificatesRouter.get('/certificates/:number', h(async (req, res) => res.json(await verifyCertificate(req.params.number))));

certificatesRouter.get(
  '/certificates/:number/pdf',
  h(async (req, res) => {
    const loaded = await loadForPublicPdf(req.params.number);
    const pdf = await renderFor(loaded);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${loaded.cert.number}.pdf"`);
    // Short cache: a template change or a renamed learner shows within minutes.
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(Buffer.from(pdf));
  }),
);

certificatesRouter.get(
  '/me/certificates',
  requireAuth,
  h(async (req, res) => {
    const rows = await prisma.certificate.findMany({
      where: { enrollment: { userId: req.user!.id } },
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
    const loaded = await loadForPdf(req.params.id, req.user!.id, req.user!.role === 'ADMIN');
    const pdf = await renderFor(loaded);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${loaded.cert.number}.pdf"`);
    res.send(Buffer.from(pdf));
  }),
);
