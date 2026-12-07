-- CreateEnum
CREATE TYPE "MetricUnit" AS ENUM ('COUNT', 'SECONDS', 'CURRENCY', 'RATIO', 'PERCENT');

-- CreateEnum
CREATE TYPE "MetricAggregation" AS ENUM ('SUM', 'NON_ADDITIVE', 'WEIGHTED_MEAN', 'LAST_VALUE', 'MAX');

-- CreateEnum
CREATE TYPE "WorkspaceKind" AS ENUM ('PERSONAL', 'BUSINESS');

-- CreateEnum
CREATE TYPE "ClientStatus" AS ENUM ('ACTIVE', 'PAUSED', 'FORMER');

-- CreateEnum
CREATE TYPE "LeadSource" AS ENUM ('WEBSITE_FORM', 'REFERRAL', 'SOCIAL', 'EVENT', 'IMPORT', 'MANUAL', 'OTHER');

-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('NEW', 'WORKING', 'CONVERTED', 'DISQUALIFIED');

-- CreateEnum
CREATE TYPE "StageKind" AS ENUM ('OPEN', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "DealStatus" AS ENUM ('OPEN', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "StageChangeSource" AS ENUM ('CREATE', 'BOARD', 'FORM', 'REOPEN', 'CONVERSION');

-- CreateEnum
CREATE TYPE "ActivitySource" AS ENUM ('USER', 'SYSTEM', 'INTEGRATION');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('OPEN', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MarketingPlatform" AS ENUM ('WEBSITE', 'INSTAGRAM', 'FACEBOOK', 'TIKTOK', 'YOUTUBE', 'LINKEDIN', 'X', 'NEWSLETTER', 'STORE', 'OTHER');

-- CreateEnum
CREATE TYPE "Grain" AS ENUM ('DAY', 'WEEK', 'MONTH', 'PERIOD', 'LIFETIME');

-- CreateEnum
CREATE TYPE "ContentType" AS ENUM ('PAGE', 'POST', 'REEL', 'STORY', 'VIDEO', 'SHORT', 'CAROUSEL', 'EMAIL', 'PRODUCT', 'OTHER');

-- CreateEnum
CREATE TYPE "ObservationOrigin" AS ENUM ('IMPORT', 'MANUAL', 'CONNECTOR');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('NEEDS_MAPPING', 'IN_REVIEW', 'COMPLETED', 'FAILED', 'CANCELLED', 'REVERTED');

-- CreateEnum
CREATE TYPE "ConflictPolicy" AS ENUM ('SUPERSEDE', 'KEEP_EXISTING');

-- CreateEnum
CREATE TYPE "ImportRowStatus" AS ENUM ('ACCEPTED', 'REJECTED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "FilePurpose" AS ENUM ('IMPORT_SOURCE', 'REPORT_PDF', 'EXPORT');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('USER', 'API_CREDENTIAL', 'SYSTEM');

-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,
    "activeOrganizationId" TEXT,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rateLimit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,

    CONSTRAINT "rateLimit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "logo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "metadata" TEXT,

    CONSTRAINT "organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inviterId" TEXT NOT NULL,

    CONSTRAINT "invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "currency" (
    "code" CHAR(3) NOT NULL,
    "name" TEXT NOT NULL,
    "minorUnits" INTEGER NOT NULL,
    "symbol" TEXT,

    CONSTRAINT "currency_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "metric_definition" (
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "unit" "MetricUnit" NOT NULL,
    "aggregation" "MetricAggregation" NOT NULL,
    "weightMetricKey" TEXT,
    "description" TEXT NOT NULL,

    CONSTRAINT "metric_definition_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "traffic_source" (
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "traffic_source_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "workspace_settings" (
    "workspaceId" TEXT NOT NULL,
    "kind" "WorkspaceKind" NOT NULL DEFAULT 'BUSINESS',
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "defaultCurrency" CHAR(3) NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'en-US',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_settings_pkey" PRIMARY KEY ("workspaceId")
);

-- CreateTable
CREATE TABLE "company" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "domain" TEXT,
    "website" TEXT,
    "industry" TEXT,
    "sizeBand" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "ownerUserId" TEXT,
    "notes" TEXT,
    "archivedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT,
    "email" TEXT,
    "emailNormalized" TEXT,
    "phone" TEXT,
    "jobTitle" TEXT,
    "companyId" UUID,
    "ownerUserId" TEXT,
    "notes" TEXT,
    "archivedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "companyId" UUID,
    "contactId" UUID,
    "status" "ClientStatus" NOT NULL DEFAULT 'ACTIVE',
    "clientSince" DATE,
    "accountManagerUserId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "companyName" TEXT,
    "source" "LeadSource" NOT NULL DEFAULT 'MANUAL',
    "sourceDetail" TEXT,
    "status" "LeadStatus" NOT NULL DEFAULT 'NEW',
    "disqualifyReason" TEXT,
    "ownerUserId" TEXT,
    "notes" TEXT,
    "convertedAt" TIMESTAMP(3),
    "convertedById" TEXT,
    "convertedContactId" UUID,
    "convertedCompanyId" UUID,
    "convertedDealId" UUID,
    "deletedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pipeline" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "currency" CHAR(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pipeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pipeline_stage" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "pipelineId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "StageKind" NOT NULL DEFAULT 'OPEN',
    "probabilityPercent" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pipeline_stage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "pipelineId" UUID NOT NULL,
    "stageId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "valueAmount" DECIMAL(19,4),
    "currency" CHAR(3) NOT NULL,
    "expectedCloseDate" DATE,
    "ownerUserId" TEXT,
    "companyId" UUID,
    "primaryContactId" UUID,
    "clientId" UUID,
    "leadId" UUID,
    "boardRank" TEXT NOT NULL,
    "status" "DealStatus" NOT NULL DEFAULT 'OPEN',
    "wonAt" TIMESTAMP(3),
    "lostAt" TIMESTAMP(3),
    "lostReason" TEXT,
    "stageEnteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_stage_history" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "dealId" UUID NOT NULL,
    "fromStageId" UUID,
    "toStageId" UUID NOT NULL,
    "fromStatus" "DealStatus",
    "toStatus" "DealStatus" NOT NULL,
    "valueAmountAtChange" DECIMAL(19,4),
    "currency" CHAR(3) NOT NULL,
    "changedById" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" "StageChangeSource" NOT NULL,

    CONSTRAINT "deal_stage_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_type" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_type_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "typeId" UUID NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER,
    "subject" TEXT NOT NULL,
    "description" TEXT,
    "createdById" TEXT,
    "source" "ActivitySource" NOT NULL DEFAULT 'USER',
    "nextActionText" TEXT,
    "nextActionDue" DATE,
    "editedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_association" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "activityId" UUID NOT NULL,
    "companyId" UUID,
    "contactId" UUID,
    "dealId" UUID,
    "leadId" UUID,
    "clientId" UUID,

    CONSTRAINT "activity_association_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priority" "TaskPriority" NOT NULL DEFAULT 'NORMAL',
    "status" "TaskStatus" NOT NULL DEFAULT 'OPEN',
    "dueDate" DATE,
    "dueAt" TIMESTAMP(3),
    "assigneeUserId" TEXT,
    "createdById" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),
    "completedById" TEXT,
    "companyId" UUID,
    "contactId" UUID,
    "dealId" UUID,
    "leadId" UUID,
    "clientId" UUID,
    "originActivityId" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketing_account" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "platform" "MarketingPlatform" NOT NULL,
    "handleOrUrl" TEXT,
    "clientId" UUID,
    "reportingTimezone" TEXT,
    "currency" CHAR(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "marketing_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dataset" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "marketingAccountId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "adapterId" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dataset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_item" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "marketingAccountId" UUID NOT NULL,
    "externalKey" TEXT NOT NULL,
    "url" TEXT,
    "title" TEXT,
    "contentType" "ContentType" NOT NULL DEFAULT 'OTHER',
    "publishedAt" DATE,
    "firstSeenBatchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metric_observation" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "marketingAccountId" UUID NOT NULL,
    "datasetId" UUID NOT NULL,
    "metricKey" TEXT NOT NULL,
    "contentItemId" UUID,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "grain" "Grain" NOT NULL,
    "trafficSourceKey" TEXT,
    "sourceLabel" TEXT,
    "geoCountry" CHAR(2),
    "geoRegion" TEXT,
    "geoCity" TEXT,
    "value" DECIMAL(24,6) NOT NULL,
    "currency" CHAR(3),
    "origin" "ObservationOrigin" NOT NULL,
    "importBatchId" UUID,
    "enteredById" TEXT,
    "supersededAt" TIMESTAMP(3),
    "supersededByBatchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metric_observation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batch" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "datasetId" UUID,
    "fileId" UUID,
    "fileName" TEXT NOT NULL,
    "fileSha256" TEXT NOT NULL,
    "adapterId" TEXT,
    "adapterVersion" TEXT,
    "structure" JSONB NOT NULL,
    "mapping" JSONB,
    "status" "ImportStatus" NOT NULL DEFAULT 'NEEDS_MAPPING',
    "conflictPolicy" "ConflictPolicy" NOT NULL DEFAULT 'SUPERSEDE',
    "rowsTotal" INTEGER NOT NULL DEFAULT 0,
    "rowsAccepted" INTEGER NOT NULL DEFAULT 0,
    "rowsRejected" INTEGER NOT NULL DEFAULT 0,
    "rowsSkipped" INTEGER NOT NULL DEFAULT 0,
    "obsNew" INTEGER NOT NULL DEFAULT 0,
    "obsUnchanged" INTEGER NOT NULL DEFAULT 0,
    "obsConflicting" INTEGER NOT NULL DEFAULT 0,
    "obsInFileDuplicate" INTEGER NOT NULL DEFAULT 0,
    "obsCommitted" INTEGER NOT NULL DEFAULT 0,
    "obsSuperseded" INTEGER NOT NULL DEFAULT 0,
    "preview" JSONB,
    "error" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committedAt" TIMESTAMP(3),
    "revertedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "import_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_row" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "batchId" UUID NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "raw" JSONB NOT NULL,
    "status" "ImportRowStatus" NOT NULL,
    "reason" TEXT,
    "errors" JSONB,
    "normalized" JSONB,

    CONSTRAINT "import_row_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mapping_template" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "adapterId" TEXT NOT NULL,
    "headerSignature" TEXT NOT NULL,
    "mapping" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mapping_template_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_object" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "storageDriver" TEXT NOT NULL DEFAULT 'local',
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "detectedMime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "purpose" "FilePurpose" NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleteAfter" TIMESTAMP(3),

    CONSTRAINT "file_object_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_event" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT NOT NULL,
    "changes" JSONB,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_event" (
    "id" UUID NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "aggregateType" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispatchedAt" TIMESTAMP(3),

    CONSTRAINT "outbox_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "worker_heartbeat" (
    "id" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "worker_heartbeat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_key" ON "session"("token");

-- CreateIndex
CREATE INDEX "session_userId_idx" ON "session"("userId");

-- CreateIndex
CREATE INDEX "account_userId_idx" ON "account"("userId");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "rateLimit_key_key" ON "rateLimit"("key");

-- CreateIndex
CREATE UNIQUE INDEX "organization_slug_key" ON "organization"("slug");

-- CreateIndex
CREATE INDEX "member_organizationId_idx" ON "member"("organizationId");

-- CreateIndex
CREATE INDEX "member_userId_idx" ON "member"("userId");

-- CreateIndex
CREATE INDEX "invitation_organizationId_idx" ON "invitation"("organizationId");

-- CreateIndex
CREATE INDEX "invitation_email_idx" ON "invitation"("email");

-- CreateIndex
CREATE INDEX "company_workspaceId_name_idx" ON "company"("workspaceId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "company_workspaceId_id_key" ON "company"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "contact_workspaceId_lastName_firstName_idx" ON "contact"("workspaceId", "lastName", "firstName");

-- CreateIndex
CREATE INDEX "contact_workspaceId_companyId_idx" ON "contact"("workspaceId", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "contact_workspaceId_id_key" ON "contact"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "client_workspaceId_id_key" ON "client"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "client_workspaceId_companyId_key" ON "client"("workspaceId", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "client_workspaceId_contactId_key" ON "client"("workspaceId", "contactId");

-- CreateIndex
CREATE INDEX "lead_workspaceId_status_createdAt_idx" ON "lead"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "lead_workspaceId_id_key" ON "lead"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_workspaceId_id_key" ON "pipeline"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "pipeline_stage_pipelineId_position_idx" ON "pipeline_stage"("pipelineId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_stage_workspaceId_id_key" ON "pipeline_stage"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_stage_pipelineId_id_key" ON "pipeline_stage"("pipelineId", "id");

-- CreateIndex
CREATE INDEX "deal_workspaceId_pipelineId_stageId_boardRank_idx" ON "deal"("workspaceId", "pipelineId", "stageId", "boardRank");

-- CreateIndex
CREATE INDEX "deal_workspaceId_status_ownerUserId_idx" ON "deal"("workspaceId", "status", "ownerUserId");

-- CreateIndex
CREATE INDEX "deal_workspaceId_wonAt_idx" ON "deal"("workspaceId", "wonAt");

-- CreateIndex
CREATE UNIQUE INDEX "deal_workspaceId_id_key" ON "deal"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "deal_stage_history_dealId_changedAt_idx" ON "deal_stage_history"("dealId", "changedAt");

-- CreateIndex
CREATE UNIQUE INDEX "activity_type_workspaceId_id_key" ON "activity_type"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "activity_type_workspaceId_key_key" ON "activity_type"("workspaceId", "key");

-- CreateIndex
CREATE INDEX "activity_workspaceId_occurredAt_idx" ON "activity"("workspaceId", "occurredAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "activity_workspaceId_id_key" ON "activity"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "activity_association_workspaceId_companyId_idx" ON "activity_association"("workspaceId", "companyId");

-- CreateIndex
CREATE INDEX "activity_association_workspaceId_contactId_idx" ON "activity_association"("workspaceId", "contactId");

-- CreateIndex
CREATE INDEX "activity_association_workspaceId_dealId_idx" ON "activity_association"("workspaceId", "dealId");

-- CreateIndex
CREATE INDEX "activity_association_workspaceId_leadId_idx" ON "activity_association"("workspaceId", "leadId");

-- CreateIndex
CREATE INDEX "activity_association_workspaceId_clientId_idx" ON "activity_association"("workspaceId", "clientId");

-- CreateIndex
CREATE INDEX "activity_association_activityId_idx" ON "activity_association"("activityId");

-- CreateIndex
CREATE INDEX "task_workspaceId_assigneeUserId_status_dueDate_idx" ON "task"("workspaceId", "assigneeUserId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "task_workspaceId_status_dueAt_idx" ON "task"("workspaceId", "status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "task_workspaceId_id_key" ON "task"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "marketing_account_workspaceId_id_key" ON "marketing_account"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "dataset_workspaceId_id_key" ON "dataset"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "dataset_marketingAccountId_name_key" ON "dataset"("marketingAccountId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "content_item_workspaceId_id_key" ON "content_item"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "content_item_marketingAccountId_externalKey_key" ON "content_item"("marketingAccountId", "externalKey");

-- CreateIndex
CREATE INDEX "metric_observation_importBatchId_idx" ON "metric_observation"("importBatchId");

-- CreateIndex
CREATE INDEX "metric_observation_supersededByBatchId_idx" ON "metric_observation"("supersededByBatchId");

-- CreateIndex
CREATE UNIQUE INDEX "metric_observation_workspaceId_id_key" ON "metric_observation"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "import_batch_workspaceId_createdAt_idx" ON "import_batch"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "import_batch_workspaceId_id_key" ON "import_batch"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "import_row_batchId_rowNumber_key" ON "import_row"("batchId", "rowNumber");

-- CreateIndex
CREATE INDEX "mapping_template_workspaceId_headerSignature_idx" ON "mapping_template"("workspaceId", "headerSignature");

-- CreateIndex
CREATE UNIQUE INDEX "mapping_template_workspaceId_name_key" ON "mapping_template"("workspaceId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "file_object_workspaceId_id_key" ON "file_object"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "audit_event_workspaceId_createdAt_idx" ON "audit_event"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "outbox_event_dispatchedAt_idx" ON "outbox_event"("dispatchedAt");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member" ADD CONSTRAINT "member_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member" ADD CONSTRAINT "member_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_settings" ADD CONSTRAINT "workspace_settings_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company" ADD CONSTRAINT "company_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact" ADD CONSTRAINT "contact_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact" ADD CONSTRAINT "contact_workspaceId_companyId_fkey" FOREIGN KEY ("workspaceId", "companyId") REFERENCES "company"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client" ADD CONSTRAINT "client_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client" ADD CONSTRAINT "client_workspaceId_companyId_fkey" FOREIGN KEY ("workspaceId", "companyId") REFERENCES "company"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client" ADD CONSTRAINT "client_workspaceId_contactId_fkey" FOREIGN KEY ("workspaceId", "contactId") REFERENCES "contact"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_workspaceId_convertedContactId_fkey" FOREIGN KEY ("workspaceId", "convertedContactId") REFERENCES "contact"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_workspaceId_convertedCompanyId_fkey" FOREIGN KEY ("workspaceId", "convertedCompanyId") REFERENCES "company"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_workspaceId_convertedDealId_fkey" FOREIGN KEY ("workspaceId", "convertedDealId") REFERENCES "deal"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline" ADD CONSTRAINT "pipeline_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline_stage" ADD CONSTRAINT "pipeline_stage_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline_stage" ADD CONSTRAINT "pipeline_stage_workspaceId_pipelineId_fkey" FOREIGN KEY ("workspaceId", "pipelineId") REFERENCES "pipeline"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_workspaceId_pipelineId_fkey" FOREIGN KEY ("workspaceId", "pipelineId") REFERENCES "pipeline"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_pipelineId_stageId_fkey" FOREIGN KEY ("pipelineId", "stageId") REFERENCES "pipeline_stage"("pipelineId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_workspaceId_companyId_fkey" FOREIGN KEY ("workspaceId", "companyId") REFERENCES "company"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_workspaceId_primaryContactId_fkey" FOREIGN KEY ("workspaceId", "primaryContactId") REFERENCES "contact"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_workspaceId_clientId_fkey" FOREIGN KEY ("workspaceId", "clientId") REFERENCES "client"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_workspaceId_leadId_fkey" FOREIGN KEY ("workspaceId", "leadId") REFERENCES "lead"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_stage_history" ADD CONSTRAINT "deal_stage_history_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_stage_history" ADD CONSTRAINT "deal_stage_history_workspaceId_dealId_fkey" FOREIGN KEY ("workspaceId", "dealId") REFERENCES "deal"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_type" ADD CONSTRAINT "activity_type_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity" ADD CONSTRAINT "activity_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity" ADD CONSTRAINT "activity_workspaceId_typeId_fkey" FOREIGN KEY ("workspaceId", "typeId") REFERENCES "activity_type"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_association" ADD CONSTRAINT "activity_association_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_association" ADD CONSTRAINT "activity_association_workspaceId_activityId_fkey" FOREIGN KEY ("workspaceId", "activityId") REFERENCES "activity"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_association" ADD CONSTRAINT "activity_association_workspaceId_companyId_fkey" FOREIGN KEY ("workspaceId", "companyId") REFERENCES "company"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_association" ADD CONSTRAINT "activity_association_workspaceId_contactId_fkey" FOREIGN KEY ("workspaceId", "contactId") REFERENCES "contact"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_association" ADD CONSTRAINT "activity_association_workspaceId_dealId_fkey" FOREIGN KEY ("workspaceId", "dealId") REFERENCES "deal"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_association" ADD CONSTRAINT "activity_association_workspaceId_leadId_fkey" FOREIGN KEY ("workspaceId", "leadId") REFERENCES "lead"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_association" ADD CONSTRAINT "activity_association_workspaceId_clientId_fkey" FOREIGN KEY ("workspaceId", "clientId") REFERENCES "client"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_workspaceId_companyId_fkey" FOREIGN KEY ("workspaceId", "companyId") REFERENCES "company"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_workspaceId_contactId_fkey" FOREIGN KEY ("workspaceId", "contactId") REFERENCES "contact"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_workspaceId_dealId_fkey" FOREIGN KEY ("workspaceId", "dealId") REFERENCES "deal"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_workspaceId_leadId_fkey" FOREIGN KEY ("workspaceId", "leadId") REFERENCES "lead"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_workspaceId_clientId_fkey" FOREIGN KEY ("workspaceId", "clientId") REFERENCES "client"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_workspaceId_originActivityId_fkey" FOREIGN KEY ("workspaceId", "originActivityId") REFERENCES "activity"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketing_account" ADD CONSTRAINT "marketing_account_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketing_account" ADD CONSTRAINT "marketing_account_workspaceId_clientId_fkey" FOREIGN KEY ("workspaceId", "clientId") REFERENCES "client"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dataset" ADD CONSTRAINT "dataset_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dataset" ADD CONSTRAINT "dataset_workspaceId_marketingAccountId_fkey" FOREIGN KEY ("workspaceId", "marketingAccountId") REFERENCES "marketing_account"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_item" ADD CONSTRAINT "content_item_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_item" ADD CONSTRAINT "content_item_workspaceId_marketingAccountId_fkey" FOREIGN KEY ("workspaceId", "marketingAccountId") REFERENCES "marketing_account"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_workspaceId_marketingAccountId_fkey" FOREIGN KEY ("workspaceId", "marketingAccountId") REFERENCES "marketing_account"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_workspaceId_datasetId_fkey" FOREIGN KEY ("workspaceId", "datasetId") REFERENCES "dataset"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_metricKey_fkey" FOREIGN KEY ("metricKey") REFERENCES "metric_definition"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_workspaceId_contentItemId_fkey" FOREIGN KEY ("workspaceId", "contentItemId") REFERENCES "content_item"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_trafficSourceKey_fkey" FOREIGN KEY ("trafficSourceKey") REFERENCES "traffic_source"("key") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_workspaceId_importBatchId_fkey" FOREIGN KEY ("workspaceId", "importBatchId") REFERENCES "import_batch"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_workspaceId_datasetId_fkey" FOREIGN KEY ("workspaceId", "datasetId") REFERENCES "dataset"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_workspaceId_fileId_fkey" FOREIGN KEY ("workspaceId", "fileId") REFERENCES "file_object"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_row" ADD CONSTRAINT "import_row_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_row" ADD CONSTRAINT "import_row_workspaceId_batchId_fkey" FOREIGN KEY ("workspaceId", "batchId") REFERENCES "import_batch"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mapping_template" ADD CONSTRAINT "mapping_template_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_object" ADD CONSTRAINT "file_object_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbox_event" ADD CONSTRAINT "outbox_event_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
