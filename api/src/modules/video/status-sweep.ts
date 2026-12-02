// Background check (2026-12-02): every minute, ask Bunny about lessons whose video is still processing, so they turn
// "ready" by themselves even when the webhook is not set up or a call was missed. Started by the server entry only.
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { syncVideoStatus } from '../admin/lessons.routes.js';

const EVERY_MS = 60_000;

/** One pass. A lesson that fails (e.g. its video was deleted at Bunny) does not stop the others. */
export async function sweepProcessingVideos(): Promise<void> {
  const lessons = await prisma.lesson.findMany({
    where: { videoStatus: 'PROCESSING', bunnyVideoId: { not: null } },
    select: { id: true },
  });
  for (const l of lessons) await syncVideoStatus(l.id).catch(() => undefined);
}

/** Returns a function that stops the check. Passes never overlap: the next one is planned after the last ends. */
export function startVideoSweep(): () => void {
  if (!config.bunnyStreamEnabled) return () => undefined;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const plan = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      void sweepProcessingVideos()
        .catch((e) => console.error('Video status check:', e instanceof Error ? e.message : e))
        .finally(plan);
    }, EVERY_MS);
    timer.unref();
  };
  plan();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
