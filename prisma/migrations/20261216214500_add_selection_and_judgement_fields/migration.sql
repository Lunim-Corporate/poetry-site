-- Selection status enum
CREATE TYPE "SelectionStatus" AS ENUM ('FORWARDED', 'POSTED');

-- Selections table
CREATE TABLE "selections" (
    "id" UUID NOT NULL,
    "judge_id" UUID NOT NULL,
    "status" "SelectionStatus" NOT NULL DEFAULT 'FORWARDED',
    "reference" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "selections_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "selections_judge_id_idx" ON "selections"("judge_id");

ALTER TABLE "selections"
  ADD CONSTRAINT "selections_judge_id_fkey"
  FOREIGN KEY ("judge_id") REFERENCES "judge_profiles"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Judgement: rename feedback → sub_review, add main_review / selection_id / prize_id
ALTER TABLE "judgements" RENAME COLUMN "feedback" TO "sub_review";

ALTER TABLE "judgements"
  ADD COLUMN "main_review" TEXT,
  ADD COLUMN "selection_id" UUID,
  ADD COLUMN "prize_id" UUID;

-- Move prize links from books → judgements (best-effort: attach to any existing judgement for the book)
UPDATE "judgements" AS j
SET "prize_id" = b."prize_id"
FROM "books" AS b
WHERE j."book_id" = b."id"
  AND b."prize_id" IS NOT NULL
  AND j."prize_id" IS NULL;

ALTER TABLE "books" DROP CONSTRAINT IF EXISTS "books_prize_id_fkey";
DROP INDEX IF EXISTS "books_prize_id_idx";
ALTER TABLE "books" DROP COLUMN IF EXISTS "prize_id";

CREATE INDEX "judgements_selection_id_idx" ON "judgements"("selection_id");
CREATE INDEX "judgements_prize_id_idx" ON "judgements"("prize_id");

ALTER TABLE "judgements"
  ADD CONSTRAINT "judgements_selection_id_fkey"
  FOREIGN KEY ("selection_id") REFERENCES "selections"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "judgements"
  ADD CONSTRAINT "judgements_prize_id_fkey"
  FOREIGN KEY ("prize_id") REFERENCES "prizes"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
