-- Emails about urgent requests (Employee Hub): an email no longer has to be about a
-- customer, and a request remembers the email that went out about it. Nothing is removed.
-- AlterTable
ALTER TABLE "sent_emails" ALTER COLUMN "customer_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "needs" ADD COLUMN     "alert_email_id" UUID;

-- AddForeignKey
ALTER TABLE "needs" ADD CONSTRAINT "needs_alert_email_id_fkey" FOREIGN KEY ("alert_email_id") REFERENCES "sent_emails"("id") ON DELETE SET NULL ON UPDATE CASCADE;
