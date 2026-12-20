-- Rename BookStatus values in place (existing rows keep their meaning).
ALTER TYPE "BookStatus" RENAME VALUE 'SUB_SELECTED' TO 'SUB_ACCEPTED';
ALTER TYPE "BookStatus" RENAME VALUE 'PRIZEWINNER' TO 'MAIN_ACCEPTED';
