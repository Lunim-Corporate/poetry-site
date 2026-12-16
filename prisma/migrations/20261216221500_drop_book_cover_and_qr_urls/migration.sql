-- Drop unused Book cover/QR URL columns.
ALTER TABLE "books" DROP COLUMN IF EXISTS "cover_image_url";
ALTER TABLE "books" DROP COLUMN IF EXISTS "qr_code_url";
