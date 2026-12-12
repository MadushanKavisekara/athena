CREATE TABLE "server_request_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"request_count" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "server_request_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "server_request_limits_expiry" ON "server_request_limits" USING btree ("expires_at");