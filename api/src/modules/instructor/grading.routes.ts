// Essay grading: the course's own instructors only. Admins cannot grade or open the queue (2026-12-03).
//   GET  /instructor/grading
//   GET  /instructor/grading/:attemptId
//   POST /instructor/grading/:attemptId  { grades: [{ questionId, points, comment? }] }
import { Router } from 'express';
import { h } from '../../lib/async.js';
import { AppError } from '../../lib/errors.js';
import { body } from '../../lib/validate.js';
import { writeAudit } from '../../lib/audit.js';
import { isAssigned } from '../../middleware/roles.js';
import { attemptForGrading, gradingQueue } from '../learning/learners.service.js';
import { gradeEssays } from '../quiz/grading.service.js';
import { gradeBody } from '../quiz/quiz.schemas.js';
import { myCourseIds } from './courses.routes.js';

export const instructorGradingRouter = Router();

// requireInstructor lets admins into /instructor/*, so they are refused here, even when assigned to the course.
instructorGradingRouter.use('/grading', (req, _res, next) => {
  if (req.user!.role !== 'INSTRUCTOR') return next(new AppError('FORBIDDEN', 403, 'Only the instructors of the course can grade'));
  next();
});

async function loadAssignedAttempt(userId: string, attemptId: string) {
  const a = await attemptForGrading(attemptId);
  if (!a) throw new AppError('NOT_FOUND', 404);
  if (!(await isAssigned(userId, a.quiz.courseId))) throw new AppError('NOT_ASSIGNED', 403);
  return a;
}

instructorGradingRouter.get('/grading', h(async (req, res) => res.json(await gradingQueue(await myCourseIds(req.user!.id)))));

instructorGradingRouter.get(
  '/grading/:attemptId',
  h(async (req, res) => res.json(await loadAssignedAttempt(req.user!.id, req.params.attemptId))),
);

instructorGradingRouter.post(
  '/grading/:attemptId',
  h(async (req, res) => {
    await loadAssignedAttempt(req.user!.id, req.params.attemptId);
    const { grades } = body(req, gradeBody);
    const result = await gradeEssays(req.params.attemptId, grades);
    await writeAudit(req.user!.id, 'attempt.grade', 'QuizAttempt', req.params.attemptId, { grades, ...result });
    res.json(result);
  }),
);
