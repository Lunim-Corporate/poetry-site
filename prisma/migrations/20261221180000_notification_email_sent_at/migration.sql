-- Track one-off judging notification emails so toggling "received" doesn't resend them.
ALTER TABLE "submissions" ADD COLUMN "received_email_sent_at" TIMESTAMP(3);
ALTER TABLE "selections" ADD COLUMN "forwarded_email_sent_at" TIMESTAMP(3);
