-- AlterTable
ALTER TABLE "entry_prices" ADD COLUMN "name" VARCHAR(100) NOT NULL DEFAULT '';

-- CreateIndex
CREATE UNIQUE INDEX "entry_prices_competition_id_name_key" ON "entry_prices"("competition_id", "name");
