-- A transfer opens the course only after an admin approves the slip. Learners who were let in while their slip was
-- still unchecked wait for the result too. Progress is kept; approving the slip opens the course again.
UPDATE "Enrollment" e
SET "suspendedAt" = CURRENT_TIMESTAMP
FROM "Course" c
WHERE c."id" = e."courseId"
  AND c."isFree" = false
  AND e."suspendedAt" IS NULL
  AND EXISTS (
    SELECT 1 FROM "Order" o JOIN "PaymentSlip" s ON s."orderId" = o."id"
    WHERE o."userId" = e."userId" AND o."courseId" = e."courseId" AND o."status" = 'AWAITING_SLIP' AND s."status" = 'PENDING'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "Order" p WHERE p."userId" = e."userId" AND p."courseId" = e."courseId" AND p."status" = 'PAID'
  );
