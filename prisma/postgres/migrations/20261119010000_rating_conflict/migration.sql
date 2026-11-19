ALTER TABLE "Tournament" ADD COLUMN "ratingConflict" INTEGER;

UPDATE "Tournament" SET "date" = date_trunc('day', "date");
