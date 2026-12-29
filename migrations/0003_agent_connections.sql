CREATE TABLE `agent_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`client_id` text NOT NULL,
	`client_name` text NOT NULL,
	`redirect_uri` text NOT NULL,
	`code_challenge` text NOT NULL,
	`level` text DEFAULT 'view' NOT NULL,
	`workspace_ids` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`connected_at` integer,
	`last_used_at` integer,
	FOREIGN KEY (`email`) REFERENCES `app_users`(`email`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `agent_connections_email` ON `agent_connections` (`email`,`created_at`);--> statement-breakpoint
CREATE TABLE `agent_tokens` (
	`hash` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`kind` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`connection_id`) REFERENCES `agent_connections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `agent_tokens_connection` ON `agent_tokens` (`connection_id`);