ALTER TABLE "ai_citations" ADD COLUMN "source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_citations" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "ai_citations" ADD COLUMN "answer" text;--> statement-breakpoint
ALTER TABLE "ai_citations" ADD COLUMN "sources" jsonb;--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "ai_overview" text;--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "ai_overview_url" text;--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "ai_overview_sources" jsonb;--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "ai_overview_checked_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "ai_citations_workspace" ON "ai_citations" USING btree ("workspace_id","checked_at");