/*
  Warnings:

  - A unique constraint covering the columns `[assignment_order]` on the table `judge_profiles` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "judge_profiles" ADD COLUMN     "assignment_order" INTEGER;

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "assigned_judge_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "judge_profiles_assignment_order_key" ON "judge_profiles"("assignment_order");

-- CreateIndex
CREATE INDEX "submissions_assigned_judge_id_idx" ON "submissions"("assigned_judge_id");

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_assigned_judge_id_fkey" FOREIGN KEY ("assigned_judge_id") REFERENCES "judge_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
