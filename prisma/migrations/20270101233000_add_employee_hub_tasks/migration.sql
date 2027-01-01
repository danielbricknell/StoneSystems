-- Employee Hub: tasks, automatic tasks and finished checklists. Only adds tables.
-- CreateEnum
CREATE TYPE "TaskRepeat" AS ENUM ('never', 'weekly', 'monthly');

-- CreateTable
CREATE TABLE "auto_tasks" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "repeats" "TaskRepeat" NOT NULL,
    "day" INTEGER NOT NULL DEFAULT 1,
    "checklist" TEXT[],
    "truck_tools" BOOLEAN NOT NULL DEFAULT false,
    "needs_truck" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auto_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hub_tasks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "auto_task_id" UUID,
    "title" TEXT NOT NULL DEFAULT '',
    "instructions" TEXT,
    "repeats" "TaskRepeat" NOT NULL DEFAULT 'never',
    "due_on" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "checklist" TEXT[],
    "ticked" TEXT[],
    "problems" TEXT,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "last_done_at" TIMESTAMP(3),
    "last_done_by" UUID,
    "undo" JSONB,
    "set_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hub_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_checks" (
    "id" UUID NOT NULL,
    "task_id" UUID,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "truck" TEXT,
    "total" INTEGER NOT NULL,
    "missed" TEXT[],
    "problems" TEXT,
    "done_by" UUID NOT NULL,
    "done_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "hub_tasks_auto_task_id_idx" ON "hub_tasks"("auto_task_id");

-- CreateIndex
CREATE UNIQUE INDEX "hub_tasks_user_id_auto_task_id_key" ON "hub_tasks"("user_id", "auto_task_id");

-- CreateIndex
CREATE INDEX "task_checks_task_id_idx" ON "task_checks"("task_id");

-- CreateIndex
CREATE INDEX "task_checks_user_id_done_at_idx" ON "task_checks"("user_id", "done_at");

-- AddForeignKey
ALTER TABLE "auto_tasks" ADD CONSTRAINT "auto_tasks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hub_tasks" ADD CONSTRAINT "hub_tasks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hub_tasks" ADD CONSTRAINT "hub_tasks_set_by_fkey" FOREIGN KEY ("set_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hub_tasks" ADD CONSTRAINT "hub_tasks_last_done_by_fkey" FOREIGN KEY ("last_done_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hub_tasks" ADD CONSTRAINT "hub_tasks_auto_task_id_fkey" FOREIGN KEY ("auto_task_id") REFERENCES "auto_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_checks" ADD CONSTRAINT "task_checks_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "hub_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_checks" ADD CONSTRAINT "task_checks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_checks" ADD CONSTRAINT "task_checks_done_by_fkey" FOREIGN KEY ("done_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

