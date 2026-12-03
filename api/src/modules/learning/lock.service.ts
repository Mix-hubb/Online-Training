// Lesson lock order + quiz unlock (spec section 4).
// Lesson N+1 is unlocked only when lesson N is completed in the CURRENT cycle.
// The quiz is unlocked only when ALL lessons are completed.
// A lesson whose video cannot be played (none uploaded, still processing, failed) cannot be completed, so it does not
// hold back the lessons after it or the quiz (2026-12-03: new lesson in a published course, video being replaced).

export interface LessonState {
  lessonId: string;
  completed: boolean;
  unlocked: boolean;
}

export const lessonLockSelect = { id: true, bunnyVideoId: true, videoStatus: true, durationSec: true } as const;
export interface LockLesson {
  id: string;
  bunnyVideoId: string | null;
  videoStatus: string;
  durationSec: number;
}

export const isPlayable = (l: Omit<LockLesson, 'id'>) => Boolean(l.bunnyVideoId) && l.videoStatus === 'READY' && l.durationSec > 0;

export function lessonStates(lessonsInOrder: LockLesson[], completedIds: Set<string>): LessonState[] {
  let prevDone = true;
  return lessonsInOrder.map((l) => {
    const completed = completedIds.has(l.id);
    const state = { lessonId: l.id, completed, unlocked: prevDone };
    prevDone = prevDone && (completed || !isPlayable(l));
    return state;
  });
}

export function quizUnlocked(lessonsInOrder: LockLesson[], completedIds: Set<string>): boolean {
  return lessonsInOrder.some((l) => completedIds.has(l.id)) && lessonsInOrder.every((l) => completedIds.has(l.id) || !isPlayable(l));
}
