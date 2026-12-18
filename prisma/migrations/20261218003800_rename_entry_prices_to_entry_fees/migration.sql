-- Rename table (data is preserved)
ALTER TABLE "entry_prices" RENAME TO "entry_fees";

-- Rename columns
ALTER TABLE "entry_fees" RENAME COLUMN "price_single_book" TO "fee_single_book";
ALTER TABLE "entry_fees" RENAME COLUMN "price_multiple_books" TO "fee_multiple_books";

-- Rename constraints and indexes to match Prisma's naming for the new table
ALTER TABLE "entry_fees" RENAME CONSTRAINT "entry_prices_pkey" TO "entry_fees_pkey";
ALTER TABLE "entry_fees" RENAME CONSTRAINT "entry_prices_competition_id_fkey" TO "entry_fees_competition_id_fkey";
ALTER INDEX "entry_prices_competition_id_idx" RENAME TO "entry_fees_competition_id_idx";
ALTER INDEX "entry_prices_competition_id_name_key" RENAME TO "entry_fees_competition_id_name_key";
