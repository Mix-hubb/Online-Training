// Footer contact channels (LandingSection "footer"). Every one becomes a link that opens the real destination.
export const PLATFORMS = {
  facebook: 'Facebook',
  line: 'LINE',
  instagram: 'Instagram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  x: 'X',
  linkedin: 'LinkedIn',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  other: 'Other link',
} as const;
export type Platform = keyof typeof PLATFORMS;
export type ContactKind = Platform | 'address' | 'phone' | 'email' | 'website';

/** Must match api/src/modules/admin/landing.routes.ts. */
export const MAX_CONTACT_LINKS = 12;

export interface FooterLink {
  platform: Platform;
  /** Text shown; empty: the platform name. */
  label: string;
  url: string;
  /** false: kept for the admin, not in the footer. */
  visible?: boolean;
}
export interface FooterContent {
  companyName?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  links?: FooterLink[];
}
export interface ContactLink {
  platform: ContactKind;
  label: string;
  url: string;
  external: boolean;
}

const isHttp = (u: string) => /^https?:\/\//i.test(u);

export function contactLinks(f: FooterContent): ContactLink[] {
  const out: ContactLink[] = [];
  const add = (platform: ContactKind, label: string | undefined, url: string, external = true) => {
    const text = label?.trim();
    // "[phone]" and the like are texts nobody has filled in yet: there is nowhere to go, so they are not shown as links.
    if (text && !/^\[.*\]$/.test(text)) out.push({ platform, label: text, url, external });
  };
  const site = f.website?.trim() ?? '';
  add('address', f.address, `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(f.address ?? '')}`);
  add('phone', f.phone, `tel:${(f.phone ?? '').replace(/[^\d+]/g, '')}`, false);
  add('email', f.email, `mailto:${(f.email ?? '').trim()}`, false);
  add('website', site.replace(/^https?:\/\//i, '').replace(/\/$/, ''), isHttp(site) ? site : `https://${site}`);
  for (const l of Array.isArray(f.links) ? f.links : []) {
    if (l.visible !== false && l.platform in PLATFORMS && isHttp(l.url ?? '')) add(l.platform, l.label || PLATFORMS[l.platform], l.url);
  }
  return out;
}
