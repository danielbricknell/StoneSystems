-- What each person may see and do (lib/permission-rules.ts). The old roles stay, so nothing is lost.
ALTER TABLE "users" ADD COLUMN "is_admin" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "permissions" JSONB;

UPDATE "users" SET "is_admin" = true FROM "roles" WHERE "roles"."id" = "users"."role_id" AND "roles"."name" = 'Admin';

-- Office/Dispatcher and Manager start as Manager.
UPDATE "users" SET "permissions" = '{"files":true,"pricing":true,"jobCosting":true,"payments":true,"reports":true,"products":false,"stock":false,"paymentsPage":false,"schedule":"edit_all","time":"all","notes":"delete","expenses":"all","customers":"delete","requests":"delete","quotes":"delete","jobs":"delete","invoices":"delete","offices":"edit","menu":["customers","requests","quotes","jobs","invoices"]}'::jsonb
FROM "roles" WHERE "roles"."id" = "users"."role_id" AND "roles"."name" IN ('Manager', 'Office/Dispatcher');

-- Everyone else starts with what most of the crew have in Jobber.
UPDATE "users" SET "permissions" = '{"files":false,"pricing":false,"jobCosting":false,"payments":false,"reports":false,"products":false,"stock":false,"paymentsPage":false,"schedule":"complete_own","time":"own","notes":"edit","expenses":"own","customers":"view","requests":"view","quotes":null,"jobs":"view","invoices":null,"offices":null,"menu":[]}'::jsonb WHERE "permissions" IS NULL;
