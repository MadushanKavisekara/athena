CREATE TABLE "beta_waitlist" (
	"email" text PRIMARY KEY NOT NULL,
	"name" text,
	"website" text,
	"status" text DEFAULT 'waiting' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "beta_waitlist" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "annotations" ADD COLUMN "owner_email" text;--> statement-breakpoint
ALTER TABLE "app_users" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "owner_email" text;--> statement-breakpoint
-- Preserve the current installation's sites under its original operator.
-- An installation with existing sites but no owner fails closed at SET NOT NULL.
UPDATE "workspaces" SET "owner_email" = (
  SELECT "email" FROM "app_users" WHERE "role" = 'owner' ORDER BY "added_at", "email" LIMIT 1
);--> statement-breakpoint
UPDATE "annotations" SET "owner_email" = COALESCE(
  (SELECT "owner_email" FROM "workspaces" WHERE "workspaces"."id" = "annotations"."workspace_id"),
  (SELECT "email" FROM "app_users" WHERE "role" = 'owner' ORDER BY "added_at", "email" LIMIT 1)
);--> statement-breakpoint
ALTER TABLE "workspaces" ALTER COLUMN "owner_email" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "annotations" ALTER COLUMN "owner_email" SET NOT NULL;--> statement-breakpoint
-- Move legacy provider settings to the operator. New users never fall back to them.
INSERT INTO "settings" ("key", "value")
SELECT "settings"."key" || ':' || "operator"."email", "settings"."value"
FROM "settings" CROSS JOIN (
  SELECT "email" FROM "app_users" WHERE "role" = 'owner' ORDER BY "added_at", "email" LIMIT 1
) AS "operator"
WHERE "settings"."key" IN ('bing_api_key', 'ai_referrer_patterns')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
DELETE FROM "settings" WHERE "key" IN ('bing_api_key', 'ai_referrer_patterns');--> statement-breakpoint
ALTER TABLE "annotations" ADD CONSTRAINT "annotations_owner_email_app_users_email_fk" FOREIGN KEY ("owner_email") REFERENCES "public"."app_users"("email") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_owner_email_app_users_email_fk" FOREIGN KEY ("owner_email") REFERENCES "public"."app_users"("email") ON DELETE no action ON UPDATE no action;