-- CreateEnum
CREATE TYPE "PrizeType" AS ENUM ('LONGLIST', 'SHORTLIST', 'WINNER');

-- AlterTable
ALTER TABLE "prizes" ADD COLUMN "prize_type" "PrizeType";

-- Backfill: match by name, then by nesting (root = Longlist, its child = Shortlist).
UPDATE "prizes" p
SET "prize_type" = CASE
  WHEN lower(p."name") = 'longlist' THEN 'LONGLIST'::"PrizeType"
  WHEN lower(p."name") = 'shortlist' THEN 'SHORTLIST'::"PrizeType"
  WHEN p."parent_prize_id" IS NULL
    AND EXISTS (SELECT 1 FROM "prizes" c WHERE c."parent_prize_id" = p."id")
    THEN 'LONGLIST'::"PrizeType"
  WHEN EXISTS (SELECT 1 FROM "prizes" c WHERE c."parent_prize_id" = p."id")
    THEN 'SHORTLIST'::"PrizeType"
  ELSE 'WINNER'::"PrizeType"
END;

ALTER TABLE "prizes" ALTER COLUMN "prize_type" SET NOT NULL;
