-- Selections become one per judge per competition.
-- Judgements no longer link to a selection; a book's selection is found via
-- its submission's competition and assigned judge.

-- 1. selections.competition_id, backfilled from the books each selection covered
ALTER TABLE "selections" ADD COLUMN "competition_id" UUID;

UPDATE "selections" AS s
SET "competition_id" = linked."competition_id"
FROM (
  SELECT DISTINCT ON (j."selection_id") j."selection_id", su."competition_id"
  FROM "judgements" j
  JOIN "books" b ON b."id" = j."book_id"
  JOIN "submissions" su ON su."id" = b."submission_id"
  WHERE j."selection_id" IS NOT NULL
  ORDER BY j."selection_id", j."created_at"
) AS linked
WHERE s."id" = linked."selection_id";

UPDATE "selections" AS s
SET "competition_id" = (
  SELECT su."competition_id" FROM "submissions" su
  WHERE su."assigned_judge_id" = s."judge_id"
  ORDER BY su."created_at" DESC
  LIMIT 1
)
WHERE s."competition_id" IS NULL;

UPDATE "selections"
SET "competition_id" = (SELECT "id" FROM "competitions" ORDER BY "start_date" DESC LIMIT 1)
WHERE "competition_id" IS NULL;

DELETE FROM "selections" WHERE "competition_id" IS NULL;

-- Keep only the latest selection per judge per competition
DELETE FROM "selections" AS s
USING "selections" AS t
WHERE s."judge_id" = t."judge_id"
  AND s."competition_id" = t."competition_id"
  AND (s."created_at", s."id") < (t."created_at", t."id");

ALTER TABLE "selections" ALTER COLUMN "competition_id" SET NOT NULL;

DROP INDEX IF EXISTS "selections_judge_id_idx";
CREATE UNIQUE INDEX "selections_judge_id_competition_id_key" ON "selections"("judge_id", "competition_id");
CREATE INDEX "selections_competition_id_idx" ON "selections"("competition_id");
ALTER TABLE "selections" ADD CONSTRAINT "selections_competition_id_fkey"
  FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2. SelectionStatus: FORWARDED/FINALISED -> SELECTED, POSTED stays
ALTER TYPE "SelectionStatus" RENAME TO "SelectionStatus_old";
CREATE TYPE "SelectionStatus" AS ENUM ('SELECTED', 'POSTED');
ALTER TABLE "selections" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "selections" ALTER COLUMN "status" TYPE "SelectionStatus"
  USING (CASE "status"::text WHEN 'POSTED' THEN 'POSTED' ELSE 'SELECTED' END)::"SelectionStatus";
ALTER TABLE "selections" ALTER COLUMN "status" SET DEFAULT 'SELECTED';
DROP TYPE "SelectionStatus_old";

-- 3. BookStatus: drop SUB_FORWARDED / SUB_POSTED (now derived from the selection)
ALTER TYPE "BookStatus" RENAME TO "BookStatus_old";
CREATE TYPE "BookStatus" AS ENUM (
  'SUBMITTED', 'SUB_RECEIVED', 'SUB_SELECTED', 'SUB_REJECTED',
  'MAIN_RECEIVED', 'MAIN_REJECTED', 'PRIZEWINNER'
);
ALTER TABLE "books" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "books" ALTER COLUMN "status" TYPE "BookStatus"
  USING (
    CASE "status"::text
      WHEN 'SUB_FORWARDED' THEN 'SUB_SELECTED'
      WHEN 'SUB_POSTED' THEN 'SUB_SELECTED'
      ELSE "status"::text
    END
  )::"BookStatus";
ALTER TABLE "books" ALTER COLUMN "status" SET DEFAULT 'SUBMITTED';
DROP TYPE "BookStatus_old";

-- 4. judgements: drop selection link, rename selected -> accepted (data kept)
ALTER TABLE "judgements" DROP CONSTRAINT IF EXISTS "judgements_selection_id_fkey";
DROP INDEX IF EXISTS "judgements_selection_id_idx";
ALTER TABLE "judgements" DROP COLUMN "selection_id";
ALTER TABLE "judgements" RENAME COLUMN "selected" TO "accepted";

-- 5. users.judging_competition_id: competition last chosen in the judging dashboards
ALTER TABLE "users" ADD COLUMN "judging_competition_id" UUID;
ALTER TABLE "users" ADD CONSTRAINT "users_judging_competition_id_fkey"
  FOREIGN KEY ("judging_competition_id") REFERENCES "competitions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
