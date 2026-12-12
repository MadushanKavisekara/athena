CREATE TABLE "user_avatars" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"content_type" text NOT NULL,
	"data" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app_users" ADD COLUMN "google_picture_url" text;--> statement-breakpoint
ALTER TABLE "app_users" ADD COLUMN "avatar_id" text;--> statement-breakpoint
ALTER TABLE "user_avatars" ADD CONSTRAINT "user_avatars_email_app_users_email_fk" FOREIGN KEY ("email") REFERENCES "public"."app_users"("email") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_avatars" ENABLE ROW LEVEL SECURITY;
