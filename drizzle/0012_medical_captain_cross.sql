ALTER TABLE "workspaces" ADD COLUMN "market_location_code" integer DEFAULT 2840 NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "market_language_code" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "index_now_key" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_share_token_unique" UNIQUE("share_token");