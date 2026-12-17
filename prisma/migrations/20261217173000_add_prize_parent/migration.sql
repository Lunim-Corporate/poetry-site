-- AlterTable
ALTER TABLE "prizes" ADD COLUMN "parent_prize_id" UUID;

-- AddForeignKey
ALTER TABLE "prizes" ADD CONSTRAINT "prizes_parent_prize_id_fkey" FOREIGN KEY ("parent_prize_id") REFERENCES "prizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "prizes_parent_prize_id_idx" ON "prizes"("parent_prize_id");
