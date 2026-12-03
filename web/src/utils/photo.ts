// Profile photo limits, the same as the api.
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Why this file cannot be a profile photo, or '' when it can. */
export function checkPhoto(f: File): string {
  if (!PHOTO_TYPES.includes(f.type)) return 'Choose a JPG, PNG or WebP image.';
  if (f.size > 5 * 1024 * 1024) return 'The photo must be 5 MB or smaller.';
  return '';
}
