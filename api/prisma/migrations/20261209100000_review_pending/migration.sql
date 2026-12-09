-- Reviews wait for an admin before they are public (2026-12-09). The new value is added on its own, because
-- Postgres cannot use an enum value in the same transaction that adds it.
ALTER TYPE "ReviewStatus" ADD VALUE IF NOT EXISTS 'PENDING' BEFORE 'VISIBLE';
