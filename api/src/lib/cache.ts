// HTTP caching for a CDN in front of the api (2026-12-02).
// Every response is `private, no-store` unless its route opts in with `cachePublic`, so a CDN that caches
// JSON never keeps a personal answer. Public routes must not read the session cookie or set cookies:
// the CDN cache key ignores cookies, so one cached answer is served to every visitor.
// Only 2xx answers are made public; errors (404 for a draft, 500) keep `no-store`.
import type { NextFunction, Request, Response } from 'express';

export const NO_STORE = 'private, no-store';

/** The CDN keeps it 30 s, so an admin edit shows up quickly; browsers ask again every time. No stale copies. */
export const PUBLIC_CACHE = 'public, max-age=0, s-maxage=30';

/** Default for every response. /files/public (local disk, development) sets its own header. */
export function noStoreByDefault(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith('/files/public/')) res.setHeader('Cache-Control', NO_STORE);
  next();
}

/** Route opt-in: a successful GET answer may be cached by browsers and the CDN. */
export function cachePublic(req: Request, res: Response, next: NextFunction) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const json = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      res.setHeader('Cache-Control', PUBLIC_CACHE);
      res.removeHeader('Set-Cookie');
    }
    return json(body);
  };
  next();
}
