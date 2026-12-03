-- A transfer opens the course as soon as the slip is uploaded; an admin who finds a wrong slip closes it again.
ALTER TABLE "Enrollment" ADD COLUMN "suspendedAt" TIMESTAMP(3);

-- Learners whose slip is already waiting get in too.
INSERT INTO "Enrollment" ("id", "userId", "courseId")
SELECT 'c' || substr(md5(random()::text || o."userId" || o."courseId"), 1, 24), o."userId", o."courseId"
FROM (
  SELECT DISTINCT o."userId", o."courseId"
  FROM "Order" o
  JOIN "PaymentSlip" s ON s."orderId" = o."id"
  WHERE o."status" = 'AWAITING_SLIP' AND s."status" = 'PENDING'
) o
ON CONFLICT ("userId", "courseId") DO NOTHING;
