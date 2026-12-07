-- Hand-written constraints, indexes and triggers that Prisma cannot express.
-- Each block cites the invariant it enforces (Architecture.md §11.8, §13).
-- Application code is the primary enforcement; these are the safety net.
-- When generating a new Prisma migration, check it does not drop anything below.

-- ─────────────────────────────────────────────────────────────
-- Fuzzy search (Architecture §11.1). Trusted extension in PostgreSQL 13+.
-- ─────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "company_name_trgm" ON "company" USING gin ("name" gin_trgm_ops);
CREATE INDEX "contact_name_trgm" ON "contact" USING gin ((coalesce("firstName", '') || ' ' || coalesce("lastName", '') || ' ' || coalesce("email", '')) gin_trgm_ops);
CREATE INDEX "lead_name_trgm" ON "lead" USING gin ((coalesce("fullName", '') || ' ' || coalesce("email", '') || ' ' || coalesce("companyName", '')) gin_trgm_ops);
CREATE INDEX "deal_title_trgm" ON "deal" USING gin ("title" gin_trgm_ops);

-- Board ordering compares fractional keys byte-wise.
ALTER TABLE "deal" ALTER COLUMN "boardRank" TYPE text COLLATE "C";

-- ─────────────────────────────────────────────────────────────
-- INV-09: no duplicate people or companies among non-deleted rows.
-- ─────────────────────────────────────────────────────────────
CREATE UNIQUE INDEX "company_workspace_domain_unique" ON "company" ("workspaceId", "domain")
  WHERE "domain" IS NOT NULL AND "deletedAt" IS NULL;
CREATE UNIQUE INDEX "contact_workspace_email_unique" ON "contact" ("workspaceId", "emailNormalized")
  WHERE "emailNormalized" IS NOT NULL AND "deletedAt" IS NULL;
ALTER TABLE "company" ADD CONSTRAINT "company_domain_normalized" CHECK ("domain" IS NULL OR "domain" = lower("domain"));
ALTER TABLE "contact" ADD CONSTRAINT "contact_email_normalized"
  CHECK (("email" IS NULL AND "emailNormalized" IS NULL) OR ("emailNormalized" = lower(btrim("email"))));

-- ─────────────────────────────────────────────────────────────
-- INV-07: a client is exactly one company OR one contact.
-- ─────────────────────────────────────────────────────────────
ALTER TABLE "client" ADD CONSTRAINT "client_exactly_one_party" CHECK (num_nonnulls("companyId", "contactId") = 1);

-- ─────────────────────────────────────────────────────────────
-- INV-08: a converted lead keeps immutable links.
-- ─────────────────────────────────────────────────────────────
ALTER TABLE "lead" ADD CONSTRAINT "lead_converted_consistent"
  CHECK (("status" = 'CONVERTED') = ("convertedAt" IS NOT NULL));
ALTER TABLE "lead" ADD CONSTRAINT "lead_disqualified_has_reason"
  CHECK ("status" <> 'DISQUALIFIED' OR "disqualifyReason" IS NOT NULL);

CREATE FUNCTION aos_guard_lead_update() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'CONVERTED' THEN
    IF ROW(NEW."status", NEW."convertedAt", NEW."convertedContactId", NEW."convertedCompanyId", NEW."convertedDealId",
           NEW."fullName", NEW."email", NEW."phone", NEW."companyName", NEW."source")
       IS DISTINCT FROM
       ROW(OLD."status", OLD."convertedAt", OLD."convertedContactId", OLD."convertedCompanyId", OLD."convertedDealId",
           OLD."fullName", OLD."email", OLD."phone", OLD."companyName", OLD."source") THEN
      RAISE EXCEPTION 'INV-08: a converted lead cannot be changed or re-converted' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER lead_guard_update BEFORE UPDATE ON "lead"
  FOR EACH ROW EXECUTE FUNCTION aos_guard_lead_update();

-- ─────────────────────────────────────────────────────────────
-- INV-05: one WON and one LOST stage per pipeline; stage kind fixed
-- while it holds deals; WON/LOST stages cannot be deleted directly.
-- ─────────────────────────────────────────────────────────────
CREATE UNIQUE INDEX "pipeline_stage_one_won" ON "pipeline_stage" ("pipelineId") WHERE "kind" = 'WON';
CREATE UNIQUE INDEX "pipeline_stage_one_lost" ON "pipeline_stage" ("pipelineId") WHERE "kind" = 'LOST';
ALTER TABLE "pipeline_stage" ADD CONSTRAINT "pipeline_stage_probability_range"
  CHECK ("probabilityPercent" IS NULL OR "probabilityPercent" BETWEEN 0 AND 100);

CREATE FUNCTION aos_guard_stage() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."kind" <> OLD."kind" AND EXISTS (SELECT 1 FROM "deal" d WHERE d."stageId" = OLD."id") THEN
      RAISE EXCEPTION 'INV-05: a stage holding deals cannot change kind' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."pipelineId" <> OLD."pipelineId" THEN
      RAISE EXCEPTION 'A stage cannot move to another pipeline' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  -- DELETE: won/lost stages only disappear with their pipeline or workspace (cascade).
  IF OLD."kind" <> 'OPEN' AND pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'INV-05: won and lost stages cannot be deleted' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER pipeline_stage_guard BEFORE UPDATE OR DELETE ON "pipeline_stage"
  FOR EACH ROW EXECUTE FUNCTION aos_guard_stage();

-- ─────────────────────────────────────────────────────────────
-- INV-03: deal status follows its stage kind; won/lost timestamps match.
-- ─────────────────────────────────────────────────────────────
ALTER TABLE "deal" ADD CONSTRAINT "deal_won_consistent" CHECK (("status" = 'WON') = ("wonAt" IS NOT NULL));
ALTER TABLE "deal" ADD CONSTRAINT "deal_lost_consistent"
  CHECK (("status" = 'LOST') = ("lostAt" IS NOT NULL) AND ("status" <> 'LOST' OR "lostReason" IS NOT NULL));
ALTER TABLE "deal" ADD CONSTRAINT "deal_value_non_negative" CHECK ("valueAmount" IS NULL OR "valueAmount" >= 0);

CREATE FUNCTION aos_guard_deal_status() RETURNS trigger AS $$
DECLARE
  stage_kind "StageKind";
BEGIN
  SELECT s."kind" INTO stage_kind FROM "pipeline_stage" s WHERE s."id" = NEW."stageId";
  IF stage_kind IS NOT NULL AND stage_kind::text <> NEW."status"::text THEN
    RAISE EXCEPTION 'INV-03: deal status % does not match stage kind %', NEW."status", stage_kind
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER deal_guard_status BEFORE INSERT OR UPDATE ON "deal"
  FOR EACH ROW EXECUTE FUNCTION aos_guard_deal_status();

-- ─────────────────────────────────────────────────────────────
-- INV-04: stage history and audit events are append-only
-- (rows only disappear through a workspace/deal cascade).
-- ─────────────────────────────────────────────────────────────
CREATE FUNCTION aos_guard_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER deal_stage_history_guard BEFORE UPDATE OR DELETE ON "deal_stage_history"
  FOR EACH ROW EXECUTE FUNCTION aos_guard_append_only();
CREATE TRIGGER audit_event_guard BEFORE UPDATE OR DELETE ON "audit_event"
  FOR EACH ROW EXECUTE FUNCTION aos_guard_append_only();

-- ─────────────────────────────────────────────────────────────
-- Activities and tasks (INV-20, INV-23)
-- ─────────────────────────────────────────────────────────────
ALTER TABLE "activity_association" ADD CONSTRAINT "activity_association_exactly_one_target"
  CHECK (num_nonnulls("companyId", "contactId", "dealId", "leadId", "clientId") = 1);
ALTER TABLE "activity" ADD CONSTRAINT "activity_duration_non_negative"
  CHECK ("durationMinutes" IS NULL OR "durationMinutes" >= 0);
ALTER TABLE "task" ADD CONSTRAINT "task_at_most_one_related"
  CHECK (num_nonnulls("companyId", "contactId", "dealId", "leadId", "clientId") <= 1);
ALTER TABLE "task" ADD CONSTRAINT "task_timed_has_date" CHECK ("dueAt" IS NULL OR "dueDate" IS NOT NULL);
ALTER TABLE "task" ADD CONSTRAINT "task_completed_consistent"
  CHECK (("status" = 'COMPLETED') = ("completedAt" IS NOT NULL));

-- ─────────────────────────────────────────────────────────────
-- Analytics (INV-10..INV-16)
-- ─────────────────────────────────────────────────────────────
-- INV-12: at most one current observation per natural key.
CREATE UNIQUE INDEX "metric_observation_current_natural_key" ON "metric_observation"
  ("marketingAccountId", "datasetId", "metricKey", "contentItemId", "periodStart", "periodEnd",
   "trafficSourceKey", "sourceLabel", "geoCountry", "geoRegion", "geoCity")
  NULLS NOT DISTINCT
  WHERE "supersededAt" IS NULL;
CREATE INDEX "metric_observation_query" ON "metric_observation"
  ("workspaceId", "marketingAccountId", "metricKey", "periodStart") WHERE "supersededAt" IS NULL;
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_period_order" CHECK ("periodEnd" >= "periodStart");
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_value_sign"
  CHECK ("value" >= 0 OR "currency" IS NOT NULL);
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_provenance"
  CHECK (("origin" = 'IMPORT') = ("importBatchId" IS NOT NULL)
     AND ("origin" <> 'MANUAL' OR "enteredById" IS NOT NULL));
ALTER TABLE "metric_observation" ADD CONSTRAINT "metric_observation_geo_shape"
  CHECK (("geoRegion" IS NULL AND "geoCity" IS NULL) OR "geoCountry" IS NOT NULL);
