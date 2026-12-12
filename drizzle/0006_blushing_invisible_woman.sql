CREATE TABLE "seo_data_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"owner_email" text NOT NULL,
	"encrypted_credentials" text,
	"login" text,
	"balance" double precision,
	"prices" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"daily_limit_micros" integer DEFAULT 1000000 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"checked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "seo_research_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"connection_id" text NOT NULL,
	"input" jsonb NOT NULL,
	"connection_revision" integer NOT NULL,
	"status" text DEFAULT 'quoted' NOT NULL,
	"reserved_micros" integer NOT NULL,
	"cost_micros" integer,
	"provider_task_id" text,
	"result" jsonb,
	"error" text,
	"saved_name" text,
	"saved_view" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "seo_data_connections" ADD CONSTRAINT "seo_data_connections_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_data_connections" ADD CONSTRAINT "seo_data_connections_owner_email_app_users_email_fk" FOREIGN KEY ("owner_email") REFERENCES "public"."app_users"("email") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_research_runs" ADD CONSTRAINT "seo_research_runs_connection_id_seo_data_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."seo_data_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "seo_connections_owner_workspace" ON "seo_data_connections" USING btree ("owner_email","workspace_id");--> statement-breakpoint
CREATE INDEX "seo_research_connection_date" ON "seo_research_runs" USING btree ("connection_id","created_at");--> statement-breakpoint
ALTER TABLE "seo_data_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "seo_research_runs" ENABLE ROW LEVEL SECURITY;
