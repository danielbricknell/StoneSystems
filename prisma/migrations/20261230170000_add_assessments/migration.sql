-- CreateTable
CREATE TABLE "assessments" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "start_time" TIMESTAMP(3),
    "end_time" TIMESTAMP(3),
    "all_day" BOOLEAN NOT NULL DEFAULT false,
    "instructions" TEXT,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_team" (
    "assessment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "assessment_team_pkey" PRIMARY KEY ("assessment_id","user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assessments_request_id_key" ON "assessments"("request_id");

-- CreateIndex
CREATE INDEX "assessment_team_user_id_idx" ON "assessment_team"("user_id");

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "service_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_team" ADD CONSTRAINT "assessment_team_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_team" ADD CONSTRAINT "assessment_team_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

