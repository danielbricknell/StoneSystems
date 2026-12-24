-- The start time before someone changed it by hand (new, empty column; no
-- existing data changes).
ALTER TABLE "time_entries" ADD COLUMN "original_clock_in" TIMESTAMP(3);
