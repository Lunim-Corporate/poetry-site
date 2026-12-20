-- Each judgement belongs to one judge, so it only ever needs one review.
ALTER TABLE "judgements" RENAME COLUMN "sub_review" TO "review";

UPDATE "judgements"
SET "review" = "main_review"
WHERE "main_review" IS NOT NULL AND btrim("main_review") <> '';

ALTER TABLE "judgements" DROP COLUMN "main_review";
