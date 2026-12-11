-- Timesheets → Pay period: approved pay periods (new table; no existing data
-- changes).
CREATE TABLE "pay_periods" (
    "id" UUID NOT NULL,
    "start_date" TEXT NOT NULL,
    "end_date" TEXT NOT NULL,
    "approved_by" UUID NOT NULL,
    "approved_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pay_periods_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pay_periods_start_date_end_date_key" ON "pay_periods"("start_date", "end_date");

ALTER TABLE "pay_periods" ADD CONSTRAINT "pay_periods_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
