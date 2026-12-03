// Zod schemas.
import { z } from 'zod';

export const progressBody = z.object({
  position: z.number().min(0).max(24 * 3600),
  /** How far the lesson was played without skipping. */
  furthest: z.number().min(0).max(24 * 3600).optional(),
  /** Seconds played since the last report (pages opened before 2026-12-04 send this instead). */
  watchedDelta: z.number().min(0).max(3600).default(0),
});
