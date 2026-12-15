-- AlterTable
ALTER TABLE "pending_checkouts" ADD COLUMN     "guest_access_expires_at" TIMESTAMP(3),
ADD COLUMN     "guest_access_token_hash" VARCHAR(64);
