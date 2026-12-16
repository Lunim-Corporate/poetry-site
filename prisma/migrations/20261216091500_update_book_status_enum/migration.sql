-- Rename RECEIVED → SUB_RECEIVED and add MAIN_REJECTED + PRIZEWINNER.
-- Recreate the enum so existing rows can be remapped safely.

CREATE TYPE "BookStatus_new" AS ENUM (
  'SUBMITTED',
  'SUB_RECEIVED',
  'SUB_SELECTED',
  'SUB_SENT',
  'SUB_REJECTED',
  'MAIN_RECEIVED',
  'MAIN_REJECTED',
  'PRIZEWINNER'
);

ALTER TABLE "books" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "books"
  ALTER COLUMN "status" TYPE TEXT
  USING ("status"::text);

UPDATE "books"
SET "status" = 'SUB_RECEIVED'
WHERE "status" = 'RECEIVED';

ALTER TABLE "books"
  ALTER COLUMN "status" TYPE "BookStatus_new"
  USING ("status"::"BookStatus_new");

ALTER TABLE "books"
  ALTER COLUMN "status" SET DEFAULT 'SUBMITTED'::"BookStatus_new";

DROP TYPE "BookStatus";

ALTER TYPE "BookStatus_new" RENAME TO "BookStatus";
