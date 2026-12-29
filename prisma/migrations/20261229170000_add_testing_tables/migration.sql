-- CreateTable
CREATE TABLE "testing_connections" (
    "system" TEXT NOT NULL,
    "account_name" TEXT,
    "access_token_enc" TEXT NOT NULL,
    "refresh_token_enc" TEXT NOT NULL,
    "access_token_expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "testing_connections_pkey" PRIMARY KEY ("system")
);

-- CreateTable
CREATE TABLE "testing_links" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "local_id" UUID,
    "data" JSONB NOT NULL,
    "problem" TEXT,
    "seen_run_id" UUID NOT NULL,
    "removed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "testing_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "testing_runs" (
    "id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "cursor" TEXT,
    "counts" JSONB NOT NULL DEFAULT '{}',
    "error" TEXT,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "progress_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "testing_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "testing_findings" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "theirs" TEXT,
    "ours" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "explained_theirs" TEXT,
    "explained_ours" TEXT,
    "file_url" TEXT,
    "first_seen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "testing_findings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "testing_notes" (
    "id" UUID NOT NULL,
    "finding_id" UUID NOT NULL,
    "author" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "testing_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "testing_links_kind_local_id_idx" ON "testing_links"("kind", "local_id");

-- CreateIndex
CREATE UNIQUE INDEX "testing_links_kind_external_id_key" ON "testing_links"("kind", "external_id");

-- CreateIndex
CREATE INDEX "testing_runs_started_at_idx" ON "testing_runs"("started_at");

-- CreateIndex
CREATE INDEX "testing_findings_status_idx" ON "testing_findings"("status");

-- CreateIndex
CREATE UNIQUE INDEX "testing_findings_kind_external_id_field_key" ON "testing_findings"("kind", "external_id", "field");

-- CreateIndex
CREATE INDEX "testing_notes_finding_id_idx" ON "testing_notes"("finding_id");

-- AddForeignKey
ALTER TABLE "testing_notes" ADD CONSTRAINT "testing_notes_finding_id_fkey" FOREIGN KEY ("finding_id") REFERENCES "testing_findings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

