// API: course learners + grading types shared with the instructor grading page.
// Admins no longer grade (admin grading page removed 2026-12-01); instructors grade via api/instructor.ts.
import { scope } from './scope';
import { get } from '../client';

export interface GradingRow {
  attemptId: string;
  submittedAt: string;
  learner: { id: string; name: string; email: string };
  course: { id: string; title: string };
  cycle: number;
}

export interface GradingAttempt {
  id: string;
  status: string;
  cycle: number;
  submittedAt: string | null;
  answers: { questionId: string; optionId: string | null; essayText: string | null; pointsAwarded: number | null; adminComment: string | null }[];
  enrollment: { user: { id: string; name: string; email: string } };
  quiz: {
    passPercent: number;
    course: { id: string; title: string };
    questions: { id: string; order: number; type: 'MCQ' | 'ESSAY'; text: string; points: number; options: { id: string; text: string; isCorrect: boolean }[] }[];
  };
}

export interface LearnerRow {
  enrollmentId: string;
  learner: { id: string; name: string; email: string; avatarUrl: string | null };
  enrolledAt: string;
  status: string;
  cycle: number;
  completedLessons: number;
  totalLessons: number;
  percent: number;
  lastActivity: string;
  attemptsThisCycle: number;
  lastAttempt: { id: string; status: string; score: number | null; maxScore: number | null; passed: boolean | null } | null;
  certificate: string | null;
}

export const learners = (courseId: string) => get<LearnerRow[]>(`${scope()}/courses/${courseId}/learners`);
