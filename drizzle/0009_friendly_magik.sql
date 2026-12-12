CREATE TABLE "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_email" text NOT NULL,
	"workspace_id" text,
	"level" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"href" text,
	"topic" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_owner_email_app_users_email_fk" FOREIGN KEY ("owner_email") REFERENCES "public"."app_users"("email") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_owner" ON "notifications" USING btree ("owner_email","created_at");--> statement-breakpoint
CREATE INDEX "notifications_topic" ON "notifications" USING btree ("owner_email","topic");--> statement-breakpoint
-- Fill keyword positions from the Search Console history already saved. Daily
-- updates keep them current from here on. Imported and hand-entered positions stay.
INSERT INTO "keyword_rankings" ("keyword_id", "date", "position", "url", "source")
SELECT "keywords"."id", "gsc_query_daily"."date", "gsc_query_daily"."position", NULL, 'gsc'
FROM "keywords"
JOIN "gsc_query_daily"
  ON "gsc_query_daily"."workspace_id" = "keywords"."workspace_id"
 AND "gsc_query_daily"."query" = lower(trim("keywords"."keyword"))
 AND "gsc_query_daily"."country" = 'all'
 AND "gsc_query_daily"."device" = 'all'
WHERE "gsc_query_daily"."position" > 0
ON CONFLICT ("keyword_id", "date") DO NOTHING;
