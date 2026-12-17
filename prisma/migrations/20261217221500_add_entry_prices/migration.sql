-- CreateTable
CREATE TABLE "entry_prices" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "price_single_book" DECIMAL(10,2) NOT NULL,
    "price_multiple_books" DECIMAL(10,2) NOT NULL,
    "from_date" DATE,
    "to_date" DATE,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "entry_prices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "entry_prices_competition_id_idx" ON "entry_prices"("competition_id");

-- AddForeignKey
ALTER TABLE "entry_prices" ADD CONSTRAINT "entry_prices_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
