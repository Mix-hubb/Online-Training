// Landing data loader: banners, sections (hero, home texts, footer, company, pinned instructors), partner logos.
import { prisma } from '../../db.js';
import { SETTINGS_KEYS } from '../payments/usdt-wallet.js';

/** Footer links the admin switched to Hide do not leave the api. */
function withoutHiddenLinks(content: unknown) {
  const c = content as { links?: unknown } | null;
  return Array.isArray(c?.links) ? { ...c, links: c.links.filter((l) => l?.visible !== false) } : content;
}

export async function loadLanding() {
  const [banners, sections, partners] = await Promise.all([
    prisma.banner.findMany({ where: { isActive: true }, orderBy: { order: 'asc' } }),
    // "bank" holds bank-transfer details and is served by /payments/bank-details instead.
    prisma.landingSection.findMany({ where: { key: { notIn: SETTINGS_KEYS } }, orderBy: { order: 'asc' } }),
    prisma.partner.findMany({
      where: { showLogo: true, logoUrl: { not: null } },
      orderBy: [{ logoOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, logoUrl: true, websiteUrl: true },
    }),
  ]);
  const byKey: Record<string, { content: unknown; isVisible: boolean; order: number }> = {};
  for (const s of sections) byKey[s.key] = { content: s.key === 'footer' ? withoutHiddenLinks(s.content) : s.content, isVisible: s.isVisible, order: s.order };
  return {
    banners: banners.map((b) => ({ id: b.id, imageUrl: b.imageUrl, linkUrl: b.linkUrl, altText: b.altText })),
    sections: byKey,
    partners,
  };
}

/** Most instructors an admin can pin; pinned ones lead the home page list in this order. */
export const MAX_PINNED_INSTRUCTORS = 24;

/** Instructor ids pinned on the landing page (section "instructors", content.pinnedIds), in pin order. */
export async function pinnedInstructorIds(): Promise<string[]> {
  const s = await prisma.landingSection.findUnique({ where: { key: 'instructors' } });
  const raw = (s?.content as { pinnedIds?: unknown } | null)?.pinnedIds;
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((x): x is string => typeof x === 'string'))].slice(0, MAX_PINNED_INSTRUCTORS);
}
