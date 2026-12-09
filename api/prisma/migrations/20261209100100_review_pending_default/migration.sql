-- New reviews start as PENDING, and every review that is public now goes back for approval (owner's decision, 2026-12-09).
ALTER TABLE "CourseReview" ALTER COLUMN "status" SET DEFAULT 'PENDING';
UPDATE "CourseReview" SET "status" = 'PENDING' WHERE "status" = 'VISIBLE';
