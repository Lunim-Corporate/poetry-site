-- Judging settings move from environment variables to each competition.
ALTER TABLE "competitions"
  ADD COLUMN "books_per_round" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN "max_books_per_bucket" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN "books_per_selection" INTEGER NOT NULL DEFAULT 10;

ALTER TABLE "competitions"
  ADD CONSTRAINT "competitions_books_per_round_positive" CHECK ("books_per_round" > 0),
  ADD CONSTRAINT "competitions_max_books_per_bucket_positive" CHECK ("max_books_per_bucket" > 0),
  ADD CONSTRAINT "competitions_books_per_selection_positive" CHECK ("books_per_selection" > 0);
