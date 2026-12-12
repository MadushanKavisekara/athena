CREATE TABLE "ai_citations" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"prompt" text NOT NULL,
	"platform" text NOT NULL,
	"was_cited" boolean DEFAULT false NOT NULL,
	"position" integer,
	"cited_url" text,
	"competitors_cited" text,
	"notes" text,
	"checked_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_referral_daily" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"date" text NOT NULL,
	"ai_source" text NOT NULL,
	"landing_page" text DEFAULT '(all)' NOT NULL,
	"sessions" double precision DEFAULT 0 NOT NULL,
	"engaged_sessions" double precision DEFAULT 0 NOT NULL,
	"conversions" double precision DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'ga4' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "annotations" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text,
	"date" text NOT NULL,
	"end_date" text,
	"title" text NOT NULL,
	"description" text,
	"type" text DEFAULT 'other' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_users" (
	"email" text PRIMARY KEY NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"name" text,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_sign_in_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "audit_done" (
	"workspace_id" text NOT NULL,
	"issue_key" text NOT NULL,
	"done_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"stage" text,
	"progress" integer DEFAULT 0 NOT NULL,
	"origin" text DEFAULT 'run' NOT NULL,
	"site" text,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"error" text,
	"pages_audited" integer,
	"avg_score" integer,
	"open_issues" integer,
	"critical_issues" integer,
	"data" jsonb
);
--> statement-breakpoint
CREATE TABLE "backlink_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"date" text NOT NULL,
	"referring_domains" integer DEFAULT 0 NOT NULL,
	"total_backlinks" integer DEFAULT 0 NOT NULL,
	"domain_rating" double precision,
	"lost_domains" integer DEFAULT 0 NOT NULL,
	"new_domains" integer DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bing_ai_imports" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"filename" text NOT NULL,
	"mode" text NOT NULL,
	"period_from" text NOT NULL,
	"period_to" text NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bing_ai_rows" (
	"id" serial PRIMARY KEY NOT NULL,
	"import_id" text NOT NULL,
	"url" text,
	"query" text,
	"date" text,
	"citations" double precision DEFAULT 0 NOT NULL,
	"total_citations" double precision,
	"intent" text,
	"topic" text
);
--> statement-breakpoint
CREATE TABLE "bing_search_stats" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"dimension" text NOT NULL,
	"key" text NOT NULL,
	"date" text NOT NULL,
	"clicks" double precision DEFAULT 0 NOT NULL,
	"impressions" double precision DEFAULT 0 NOT NULL,
	"position" double precision DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "channels" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"color" text DEFAULT 'blue' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competitor_keywords" (
	"id" serial PRIMARY KEY NOT NULL,
	"snapshot_id" text NOT NULL,
	"keyword" text NOT NULL,
	"position" double precision NOT NULL,
	"previous_position" double precision,
	"volume" integer,
	"difficulty" integer,
	"url" text,
	"traffic" double precision,
	"intent" text
);
--> statement-breakpoint
CREATE TABLE "competitor_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"competitor_id" text NOT NULL,
	"date" text NOT NULL,
	"filename" text NOT NULL,
	"keywords_count" integer DEFAULT 0 NOT NULL,
	"traffic" double precision,
	"authority_score" double precision,
	"referring_domains" integer,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competitors" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"domain" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connections" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"provider" text NOT NULL,
	"status" text DEFAULT 'disconnected' NOT NULL,
	"config" jsonb,
	"credentials" jsonb,
	"last_synced_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_items" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"title" text NOT NULL,
	"target_keyword" text,
	"keyword_id" text,
	"target_url" text,
	"status" text DEFAULT 'planned' NOT NULL,
	"kind" text DEFAULT 'new' NOT NULL,
	"sort_order" double precision DEFAULT 0 NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"blocked_reason" text,
	"planned_publish_date" text,
	"published_at" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "google_credentials" (
	"workspace_id" text PRIMARY KEY NOT NULL,
	"email" text,
	"encrypted_tokens" text NOT NULL,
	"scopes" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gsc_export_batches" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"sha256" text NOT NULL,
	"filename" text NOT NULL,
	"date_from" text NOT NULL,
	"date_to" text NOT NULL,
	"search_type" text NOT NULL,
	"date_filter" text,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gsc_export_rows" (
	"id" serial PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"dimension" text NOT NULL,
	"key" text NOT NULL,
	"clicks" double precision NOT NULL,
	"impressions" double precision NOT NULL,
	"position" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gsc_page_daily" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"date" text NOT NULL,
	"page" text NOT NULL,
	"clicks" double precision DEFAULT 0 NOT NULL,
	"impressions" double precision DEFAULT 0 NOT NULL,
	"ctr" double precision DEFAULT 0 NOT NULL,
	"position" double precision DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'gsc' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gsc_query_daily" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"date" text NOT NULL,
	"query" text NOT NULL,
	"country" text DEFAULT 'all' NOT NULL,
	"device" text DEFAULT 'all' NOT NULL,
	"clicks" double precision DEFAULT 0 NOT NULL,
	"impressions" double precision DEFAULT 0 NOT NULL,
	"ctr" double precision DEFAULT 0 NOT NULL,
	"position" double precision DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'gsc' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"filename" text NOT NULL,
	"target" text NOT NULL,
	"mapping" jsonb,
	"rows_imported" integer DEFAULT 0 NOT NULL,
	"rows_skipped" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "index_pages" (
	"workspace_id" text NOT NULL,
	"url" text NOT NULL,
	"in_sitemap" boolean DEFAULT false NOT NULL,
	"verdict" text,
	"coverage_state" text,
	"robots_txt_state" text,
	"indexing_state" text,
	"page_fetch_state" text,
	"last_crawl_time" text,
	"google_canonical" text,
	"user_canonical" text,
	"inspection_link" text,
	"checked_at" timestamp with time zone,
	"previous_verdict" text,
	"previous_coverage_state" text,
	"dropped_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "index_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"checked" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"error" text,
	"sitemaps" jsonb
);
--> statement-breakpoint
CREATE TABLE "keyword_rankings" (
	"id" serial PRIMARY KEY NOT NULL,
	"keyword_id" text NOT NULL,
	"date" text NOT NULL,
	"position" double precision NOT NULL,
	"url" text,
	"source" text DEFAULT 'manual' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keywords" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"keyword" text NOT NULL,
	"target_url" text,
	"volume" integer,
	"difficulty" integer,
	"intent" text,
	"tags" text,
	"is_target" boolean DEFAULT false NOT NULL,
	"priority" text,
	"cluster" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "metric_daily" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"channel_id" text NOT NULL,
	"date" text NOT NULL,
	"metric_key" text NOT NULL,
	"value" double precision NOT NULL,
	"source" text NOT NULL,
	"connection_id" text,
	"is_override" boolean DEFAULT false NOT NULL,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seo_call_bookings" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"booking_date" text NOT NULL,
	"channel_id" text NOT NULL,
	"landing_page" text,
	"lead_label" text,
	"attribution_note" text NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"connection_id" text,
	"provider" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text DEFAULT 'running' NOT NULL,
	"rows_written" integer DEFAULT 0 NOT NULL,
	"rows_skipped" integer DEFAULT 0 NOT NULL,
	"date_from" text,
	"date_to" text,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"domain" text NOT NULL,
	"gsc_property" text,
	"ga4_property_id" text,
	"rank_provider" text,
	"bing_site_url" text,
	"icon" text DEFAULT '🌐' NOT NULL,
	"color" text DEFAULT 'blue' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "audit_done" ADD CONSTRAINT "audit_done_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_runs" ADD CONSTRAINT "audit_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bing_ai_imports" ADD CONSTRAINT "bing_ai_imports_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bing_ai_rows" ADD CONSTRAINT "bing_ai_rows_import_id_bing_ai_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."bing_ai_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitor_keywords" ADD CONSTRAINT "competitor_keywords_snapshot_id_competitor_snapshots_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."competitor_snapshots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitor_snapshots" ADD CONSTRAINT "competitor_snapshots_competitor_id_competitors_id_fk" FOREIGN KEY ("competitor_id") REFERENCES "public"."competitors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitors" ADD CONSTRAINT "competitors_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_credentials" ADD CONSTRAINT "google_credentials_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gsc_export_batches" ADD CONSTRAINT "gsc_export_batches_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gsc_export_rows" ADD CONSTRAINT "gsc_export_rows_batch_id_gsc_export_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."gsc_export_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "index_pages" ADD CONSTRAINT "index_pages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "index_runs" ADD CONSTRAINT "index_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keyword_rankings" ADD CONSTRAINT "keyword_rankings_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "metric_daily" ADD CONSTRAINT "metric_daily_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_call_bookings" ADD CONSTRAINT "seo_call_bookings_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_referral_key" ON "ai_referral_daily" USING btree ("workspace_id","date","ai_source","landing_page");--> statement-breakpoint
CREATE INDEX "ai_referral_date" ON "ai_referral_daily" USING btree ("workspace_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "audit_done_key" ON "audit_done" USING btree ("workspace_id","issue_key");--> statement-breakpoint
CREATE INDEX "audit_runs_workspace" ON "audit_runs" USING btree ("workspace_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "backlink_snapshots_key" ON "backlink_snapshots" USING btree ("workspace_id","date");--> statement-breakpoint
CREATE INDEX "bing_ai_imports_workspace" ON "bing_ai_imports" USING btree ("workspace_id","period_to");--> statement-breakpoint
CREATE INDEX "bing_ai_rows_import" ON "bing_ai_rows" USING btree ("import_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bing_search_key" ON "bing_search_stats" USING btree ("workspace_id","dimension","date","key");--> statement-breakpoint
CREATE INDEX "bing_search_date" ON "bing_search_stats" USING btree ("workspace_id","dimension","date");--> statement-breakpoint
CREATE INDEX "competitor_keywords_snapshot" ON "competitor_keywords" USING btree ("snapshot_id");--> statement-breakpoint
CREATE INDEX "competitor_keywords_keyword" ON "competitor_keywords" USING btree ("keyword");--> statement-breakpoint
CREATE UNIQUE INDEX "competitor_snapshots_date" ON "competitor_snapshots" USING btree ("competitor_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "competitors_domain" ON "competitors" USING btree ("workspace_id","domain");--> statement-breakpoint
CREATE UNIQUE INDEX "connections_ws_provider" ON "connections" USING btree ("workspace_id","provider");--> statement-breakpoint
CREATE INDEX "content_items_workspace_status" ON "content_items" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "content_items_published" ON "content_items" USING btree ("workspace_id","published_at");--> statement-breakpoint
CREATE INDEX "content_items_keyword" ON "content_items" USING btree ("keyword_id");--> statement-breakpoint
CREATE UNIQUE INDEX "gsc_export_workspace_hash" ON "gsc_export_batches" USING btree ("workspace_id","sha256");--> statement-breakpoint
CREATE INDEX "gsc_export_workspace_date" ON "gsc_export_batches" USING btree ("workspace_id","date_to");--> statement-breakpoint
CREATE INDEX "gsc_export_rows_batch_dimension" ON "gsc_export_rows" USING btree ("batch_id","dimension");--> statement-breakpoint
CREATE UNIQUE INDEX "gsc_page_key" ON "gsc_page_daily" USING btree ("workspace_id","date","page");--> statement-breakpoint
CREATE INDEX "gsc_page_date" ON "gsc_page_daily" USING btree ("workspace_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "gsc_query_key" ON "gsc_query_daily" USING btree ("workspace_id","date","query","country","device");--> statement-breakpoint
CREATE INDEX "gsc_query_date" ON "gsc_query_daily" USING btree ("workspace_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "index_pages_key" ON "index_pages" USING btree ("workspace_id","url");--> statement-breakpoint
CREATE INDEX "index_runs_workspace" ON "index_runs" USING btree ("workspace_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "keyword_rankings_key" ON "keyword_rankings" USING btree ("keyword_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "keywords_key" ON "keywords" USING btree ("workspace_id","keyword");--> statement-breakpoint
CREATE INDEX "keywords_targets" ON "keywords" USING btree ("workspace_id","is_target");--> statement-breakpoint
CREATE UNIQUE INDEX "metric_daily_key" ON "metric_daily" USING btree ("workspace_id","channel_id","date","metric_key");--> statement-breakpoint
CREATE INDEX "metric_daily_lookup" ON "metric_daily" USING btree ("workspace_id","channel_id","date");--> statement-breakpoint
CREATE INDEX "seo_calls_workspace_date" ON "seo_call_bookings" USING btree ("workspace_id","booking_date");--> statement-breakpoint
CREATE INDEX "seo_calls_workspace_channel" ON "seo_call_bookings" USING btree ("workspace_id","channel_id");