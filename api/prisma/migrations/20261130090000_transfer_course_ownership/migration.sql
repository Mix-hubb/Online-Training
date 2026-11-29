-- 2026-11-30: instructors own all course content. Every older admin-made course (no owner) goes to its
-- earliest assigned instructor who is active and approved. Courses with no such instructor stay with the
-- admins until an admin transfers them (POST /admin/courses/:id/transfer).
UPDATE "Course" c
SET "ownerId" = pick."userId"
FROM (
  SELECT DISTINCT ON (ci."courseId") ci."courseId", ci."userId"
  FROM "CourseInstructor" ci
  JOIN "User" u ON u."id" = ci."userId"
  JOIN "InstructorProfile" p ON p."userId" = ci."userId"
  WHERE u."role" = 'INSTRUCTOR' AND u."status" = 'ACTIVE' AND p."status" = 'APPROVED'
  ORDER BY ci."courseId", ci."assignedAt" ASC, ci."userId" ASC
) pick
WHERE c."id" = pick."courseId" AND c."ownerId" IS NULL;
