-- Quotes get an optional title, like Jobber; it becomes the job title on conversion.
ALTER TABLE "quotes" ADD COLUMN "title" TEXT;
