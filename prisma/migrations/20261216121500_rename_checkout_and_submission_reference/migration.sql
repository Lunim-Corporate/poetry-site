-- Rename pending_checkouts → checkouts
ALTER TABLE "pending_checkouts" RENAME TO "checkouts";

ALTER INDEX "pending_checkouts_pkey" RENAME TO "checkouts_pkey";
ALTER INDEX "pending_checkouts_stripe_payment_intent_id_key" RENAME TO "checkouts_stripe_payment_intent_id_key";
ALTER INDEX "pending_checkouts_entry_token_key" RENAME TO "checkouts_entry_token_key";
ALTER INDEX "pending_checkouts_user_id_idx" RENAME TO "checkouts_user_id_idx";
ALTER INDEX "pending_checkouts_competition_id_idx" RENAME TO "checkouts_competition_id_idx";

ALTER TABLE "checkouts" RENAME CONSTRAINT "pending_checkouts_user_id_fkey" TO "checkouts_user_id_fkey";
ALTER TABLE "checkouts" RENAME CONSTRAINT "pending_checkouts_competition_id_fkey" TO "checkouts_competition_id_fkey";

-- Rename submissions.pending_checkout_id → checkout_id
ALTER TABLE "submissions" RENAME COLUMN "pending_checkout_id" TO "checkout_id";
ALTER INDEX "submissions_pending_checkout_id_key" RENAME TO "submissions_checkout_id_key";
ALTER TABLE "submissions" RENAME CONSTRAINT "submissions_pending_checkout_id_fkey" TO "submissions_checkout_id_fkey";

-- Add submission.reference and backfill from existing book references (strip trailing -NN)
ALTER TABLE "submissions" ADD COLUMN "reference" VARCHAR(50);

UPDATE "submissions" AS s
SET "reference" = regexp_replace(
  (
    SELECT b."reference"
    FROM "books" AS b
    WHERE b."submission_id" = s."id"
    ORDER BY b."created_at" ASC
    LIMIT 1
  ),
  '-\d+$',
  ''
)
WHERE EXISTS (
  SELECT 1 FROM "books" AS b WHERE b."submission_id" = s."id"
);

-- Fallback for any submission without books
UPDATE "submissions"
SET "reference" = 'MAYA-' || EXTRACT(YEAR FROM "created_at")::text || '-' || UPPER(REPLACE("id"::text, '-', ''))
WHERE "reference" IS NULL;

ALTER TABLE "submissions" ALTER COLUMN "reference" SET NOT NULL;
CREATE UNIQUE INDEX "submissions_reference_key" ON "submissions"("reference");

-- Drop submission title
ALTER TABLE "submissions" DROP COLUMN "title";

-- Convert book.reference to book number within submission
ALTER TABLE "books" DROP CONSTRAINT IF EXISTS "books_reference_key";
DROP INDEX IF EXISTS "books_reference_key";

UPDATE "books"
SET "reference" = COALESCE(
  ((regexp_match("reference", '-(\d+)$'))[1])::integer::text,
  CASE
    WHEN "reference" ~ '^\d+$' THEN ("reference")::integer::text
    ELSE NULL
  END,
  '1'
);

ALTER TABLE "books" ALTER COLUMN "reference" TYPE VARCHAR(10);

CREATE UNIQUE INDEX "books_submission_id_reference_key" ON "books"("submission_id", "reference");
