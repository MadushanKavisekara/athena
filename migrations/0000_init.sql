CREATE TABLE `ai_citations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`prompt` text NOT NULL,
	`platform` text NOT NULL,
	`was_cited` integer DEFAULT false NOT NULL,
	`position` integer,
	`cited_url` text,
	`competitors_cited` text,
	`notes` text,
	`checked_at` text NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`model` text,
	`answer` text,
	`sources` text
);
--> statement-breakpoint
CREATE INDEX `ai_citations_workspace` ON `ai_citations` (`workspace_id`,`checked_at`);--> statement-breakpoint
CREATE TABLE `ai_referral_daily` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text NOT NULL,
	`date` text NOT NULL,
	`ai_source` text NOT NULL,
	`landing_page` text DEFAULT '(all)' NOT NULL,
	`sessions` real DEFAULT 0 NOT NULL,
	`engaged_sessions` real DEFAULT 0 NOT NULL,
	`conversions` real DEFAULT 0 NOT NULL,
	`source` text DEFAULT 'ga4' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_referral_key` ON `ai_referral_daily` (`workspace_id`,`date`,`ai_source`,`landing_page`);--> statement-breakpoint
CREATE INDEX `ai_referral_date` ON `ai_referral_daily` (`workspace_id`,`date`);--> statement-breakpoint
CREATE TABLE `annotations` (
	`owner_email` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text,
	`date` text NOT NULL,
	`end_date` text,
	`title` text NOT NULL,
	`description` text,
	`type` text DEFAULT 'other' NOT NULL,
	FOREIGN KEY (`owner_email`) REFERENCES `app_users`(`email`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `app_users` (
	`active` integer DEFAULT true NOT NULL,
	`email` text PRIMARY KEY NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`name` text,
	`picture` text,
	`added_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`last_sign_in_at` integer,
	`avatar_id` text
);
--> statement-breakpoint
CREATE TABLE `audit_done` (
	`workspace_id` text NOT NULL,
	`issue_key` text NOT NULL,
	`done_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `audit_done_key` ON `audit_done` (`workspace_id`,`issue_key`);--> statement-breakpoint
CREATE TABLE `audit_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`stage` text,
	`progress` integer DEFAULT 0 NOT NULL,
	`origin` text DEFAULT 'run' NOT NULL,
	`site` text,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`error` text,
	`pages_audited` integer,
	`avg_score` integer,
	`open_issues` integer,
	`critical_issues` integer,
	`data` text,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `audit_runs_workspace` ON `audit_runs` (`workspace_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `backlink_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text NOT NULL,
	`date` text NOT NULL,
	`referring_domains` integer DEFAULT 0 NOT NULL,
	`total_backlinks` integer DEFAULT 0 NOT NULL,
	`domain_rating` real,
	`lost_domains` integer DEFAULT 0 NOT NULL,
	`new_domains` integer DEFAULT 0 NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `backlink_snapshots_key` ON `backlink_snapshots` (`workspace_id`,`date`);--> statement-breakpoint
CREATE TABLE `beta_waitlist` (
	`email` text PRIMARY KEY NOT NULL,
	`name` text,
	`website` text,
	`status` text DEFAULT 'waiting' NOT NULL,
	`joined_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `bing_ai_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`filename` text NOT NULL,
	`mode` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`imported_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bing_ai_imports_workspace` ON `bing_ai_imports` (`workspace_id`,`period_to`);--> statement-breakpoint
CREATE TABLE `bing_ai_rows` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`import_id` text NOT NULL,
	`url` text,
	`query` text,
	`date` text,
	`citations` real DEFAULT 0 NOT NULL,
	`total_citations` real,
	`intent` text,
	`topic` text,
	FOREIGN KEY (`import_id`) REFERENCES `bing_ai_imports`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bing_ai_rows_import` ON `bing_ai_rows` (`import_id`);--> statement-breakpoint
CREATE TABLE `bing_search_stats` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text NOT NULL,
	`dimension` text NOT NULL,
	`key` text NOT NULL,
	`date` text NOT NULL,
	`clicks` real DEFAULT 0 NOT NULL,
	`impressions` real DEFAULT 0 NOT NULL,
	`position` real DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bing_search_key` ON `bing_search_stats` (`workspace_id`,`dimension`,`date`,`key`);--> statement-breakpoint
CREATE INDEX `bing_search_date` ON `bing_search_stats` (`workspace_id`,`dimension`,`date`);--> statement-breakpoint
CREATE TABLE `channels` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`color` text DEFAULT 'blue' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `competitor_keywords` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`snapshot_id` text NOT NULL,
	`keyword` text NOT NULL,
	`position` real NOT NULL,
	`previous_position` real,
	`volume` integer,
	`difficulty` integer,
	`url` text,
	`traffic` real,
	`intent` text,
	FOREIGN KEY (`snapshot_id`) REFERENCES `competitor_snapshots`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `competitor_keywords_snapshot` ON `competitor_keywords` (`snapshot_id`);--> statement-breakpoint
CREATE INDEX `competitor_keywords_keyword` ON `competitor_keywords` (`keyword`);--> statement-breakpoint
CREATE TABLE `competitor_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`competitor_id` text NOT NULL,
	`date` text NOT NULL,
	`filename` text NOT NULL,
	`keywords_count` integer DEFAULT 0 NOT NULL,
	`traffic` real,
	`authority_score` real,
	`referring_domains` integer,
	`imported_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`competitor_id`) REFERENCES `competitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `competitor_snapshots_date` ON `competitor_snapshots` (`competitor_id`,`date`);--> statement-breakpoint
CREATE TABLE `competitors` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`domain` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `competitors_domain` ON `competitors` (`workspace_id`,`domain`);--> statement-breakpoint
CREATE TABLE `connections` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`provider` text NOT NULL,
	`status` text DEFAULT 'disconnected' NOT NULL,
	`config` text,
	`credentials` text,
	`last_synced_at` integer,
	`last_error` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `connections_ws_provider` ON `connections` (`workspace_id`,`provider`);--> statement-breakpoint
CREATE TABLE `content_items` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`title` text NOT NULL,
	`target_keyword` text,
	`keyword_id` text,
	`target_url` text,
	`status` text DEFAULT 'planned' NOT NULL,
	`kind` text DEFAULT 'new' NOT NULL,
	`sort_order` real DEFAULT 0 NOT NULL,
	`blocked` integer DEFAULT false NOT NULL,
	`blocked_reason` text,
	`planned_publish_date` text,
	`published_at` text,
	`notes` text,
	`custom` text DEFAULT '{}' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`keyword_id`) REFERENCES `keywords`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `content_items_workspace_status` ON `content_items` (`workspace_id`,`status`);--> statement-breakpoint
CREATE INDEX `content_items_published` ON `content_items` (`workspace_id`,`published_at`);--> statement-breakpoint
CREATE INDEX `content_items_keyword` ON `content_items` (`keyword_id`);--> statement-breakpoint
CREATE TABLE `custom_fields` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`entity` text NOT NULL,
	`label` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `custom_fields_workspace` ON `custom_fields` (`workspace_id`,`entity`);--> statement-breakpoint
CREATE TABLE `google_credentials` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`email` text,
	`encrypted_tokens` text NOT NULL,
	`scopes` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `gsc_export_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`sha256` text NOT NULL,
	`filename` text NOT NULL,
	`date_from` text NOT NULL,
	`date_to` text NOT NULL,
	`search_type` text NOT NULL,
	`date_filter` text,
	`imported_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gsc_export_workspace_hash` ON `gsc_export_batches` (`workspace_id`,`sha256`);--> statement-breakpoint
CREATE INDEX `gsc_export_workspace_date` ON `gsc_export_batches` (`workspace_id`,`date_to`);--> statement-breakpoint
CREATE TABLE `gsc_export_rows` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`batch_id` text NOT NULL,
	`dimension` text NOT NULL,
	`key` text NOT NULL,
	`clicks` real NOT NULL,
	`impressions` real NOT NULL,
	`position` real NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `gsc_export_batches`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `gsc_export_rows_batch_dimension` ON `gsc_export_rows` (`batch_id`,`dimension`);--> statement-breakpoint
CREATE TABLE `gsc_page_daily` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text NOT NULL,
	`date` text NOT NULL,
	`page` text NOT NULL,
	`clicks` real DEFAULT 0 NOT NULL,
	`impressions` real DEFAULT 0 NOT NULL,
	`ctr` real DEFAULT 0 NOT NULL,
	`position` real DEFAULT 0 NOT NULL,
	`source` text DEFAULT 'gsc' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gsc_page_key` ON `gsc_page_daily` (`workspace_id`,`date`,`page`);--> statement-breakpoint
CREATE INDEX `gsc_page_date` ON `gsc_page_daily` (`workspace_id`,`date`);--> statement-breakpoint
CREATE TABLE `gsc_query_daily` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text NOT NULL,
	`date` text NOT NULL,
	`query` text NOT NULL,
	`country` text DEFAULT 'all' NOT NULL,
	`device` text DEFAULT 'all' NOT NULL,
	`clicks` real DEFAULT 0 NOT NULL,
	`impressions` real DEFAULT 0 NOT NULL,
	`ctr` real DEFAULT 0 NOT NULL,
	`position` real DEFAULT 0 NOT NULL,
	`source` text DEFAULT 'gsc' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gsc_query_key` ON `gsc_query_daily` (`workspace_id`,`date`,`query`,`country`,`device`);--> statement-breakpoint
CREATE INDEX `gsc_query_date` ON `gsc_query_daily` (`workspace_id`,`date`);--> statement-breakpoint
CREATE TABLE `import_column_memory` (
	`workspace_id` text NOT NULL,
	`entity` text NOT NULL,
	`header` text NOT NULL,
	`target` text NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `import_column_memory_key` ON `import_column_memory` (`workspace_id`,`entity`,`header`);--> statement-breakpoint
CREATE TABLE `imports` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`filename` text NOT NULL,
	`target` text NOT NULL,
	`mapping` text,
	`rows_imported` integer DEFAULT 0 NOT NULL,
	`rows_skipped` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `index_pages` (
	`workspace_id` text NOT NULL,
	`url` text NOT NULL,
	`in_sitemap` integer DEFAULT false NOT NULL,
	`verdict` text,
	`coverage_state` text,
	`robots_txt_state` text,
	`indexing_state` text,
	`page_fetch_state` text,
	`last_crawl_time` text,
	`google_canonical` text,
	`user_canonical` text,
	`inspection_link` text,
	`checked_at` integer,
	`previous_verdict` text,
	`previous_coverage_state` text,
	`dropped_at` integer,
	`error` text,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `index_pages_key` ON `index_pages` (`workspace_id`,`url`);--> statement-breakpoint
CREATE TABLE `index_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`total` integer DEFAULT 0 NOT NULL,
	`checked` integer DEFAULT 0 NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`error` text,
	`sitemaps` text,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `index_runs_workspace` ON `index_runs` (`workspace_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `keyword_rankings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keyword_id` text NOT NULL,
	`date` text NOT NULL,
	`position` real NOT NULL,
	`url` text,
	`source` text DEFAULT 'manual' NOT NULL,
	FOREIGN KEY (`keyword_id`) REFERENCES `keywords`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `keyword_rankings_key` ON `keyword_rankings` (`keyword_id`,`date`);--> statement-breakpoint
CREATE TABLE `keywords` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`keyword` text NOT NULL,
	`target_url` text,
	`volume` integer,
	`difficulty` integer,
	`intent` text,
	`tags` text,
	`is_target` integer DEFAULT false NOT NULL,
	`priority` text,
	`cluster` text,
	`notes` text,
	`custom` text DEFAULT '{}' NOT NULL,
	`ai_overview` text,
	`ai_overview_url` text,
	`ai_overview_sources` text,
	`ai_overview_checked_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `keywords_key` ON `keywords` (`workspace_id`,`keyword`);--> statement-breakpoint
CREATE INDEX `keywords_targets` ON `keywords` (`workspace_id`,`is_target`);--> statement-breakpoint
CREATE TABLE `metric_daily` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`date` text NOT NULL,
	`metric_key` text NOT NULL,
	`value` real NOT NULL,
	`source` text NOT NULL,
	`connection_id` text,
	`is_override` integer DEFAULT false NOT NULL,
	`note` text,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `metric_daily_key` ON `metric_daily` (`workspace_id`,`channel_id`,`date`,`metric_key`);--> statement-breakpoint
CREATE INDEX `metric_daily_lookup` ON `metric_daily` (`workspace_id`,`channel_id`,`date`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`workspace_id` text,
	`level` text NOT NULL,
	`title` text NOT NULL,
	`body` text,
	`href` text,
	`topic` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`read_at` integer,
	FOREIGN KEY (`owner_email`) REFERENCES `app_users`(`email`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notifications_owner` ON `notifications` (`owner_email`,`created_at`);--> statement-breakpoint
CREATE INDEX `notifications_topic` ON `notifications` (`owner_email`,`topic`);--> statement-breakpoint
CREATE TABLE `seo_data_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`owner_email` text NOT NULL,
	`encrypted_credentials` text,
	`login` text,
	`balance` real,
	`prices` text DEFAULT '{}' NOT NULL,
	`daily_limit_micros` integer DEFAULT 1000000 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`checked_at` integer,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_email`) REFERENCES `app_users`(`email`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `seo_connections_owner_workspace` ON `seo_data_connections` (`owner_email`,`workspace_id`);--> statement-breakpoint
CREATE TABLE `seo_research_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`input` text NOT NULL,
	`connection_revision` integer NOT NULL,
	`status` text DEFAULT 'quoted' NOT NULL,
	`reserved_micros` integer NOT NULL,
	`cost_micros` integer,
	`provider_task_id` text,
	`result` text,
	`error` text,
	`saved_name` text,
	`saved_view` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`started_at` integer,
	`completed_at` integer,
	FOREIGN KEY (`connection_id`) REFERENCES `seo_data_connections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `seo_research_connection_date` ON `seo_research_runs` (`connection_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `server_request_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`request_count` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `server_request_limits_expiry` ON `server_request_limits` (`expires_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text
);
--> statement-breakpoint
CREATE TABLE `sync_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text NOT NULL,
	`connection_id` text,
	`provider` text NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`status` text DEFAULT 'running' NOT NULL,
	`rows_written` integer DEFAULT 0 NOT NULL,
	`rows_skipped` integer DEFAULT 0 NOT NULL,
	`date_from` text,
	`date_to` text,
	`error` text
);
--> statement-breakpoint
CREATE TABLE `user_avatars` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`content_type` text NOT NULL,
	`data` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`email`) REFERENCES `app_users`(`email`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `workspaces` (
	`owner_email` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`domain` text NOT NULL,
	`gsc_property` text,
	`ga4_property_id` text,
	`rank_provider` text,
	`bing_site_url` text,
	`hidden_pages` text DEFAULT '[]' NOT NULL,
	`icon` text DEFAULT '🌐' NOT NULL,
	`color` text DEFAULT 'blue' NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`is_sample` integer DEFAULT false NOT NULL,
	`onboarding_completed_at` integer,
	`market_location_code` integer DEFAULT 2840 NOT NULL,
	`market_language_code` text DEFAULT 'en' NOT NULL,
	`share_token` text,
	`index_now_key` text,
	`archived_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`owner_email`) REFERENCES `app_users`(`email`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspaces_slug_unique` ON `workspaces` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `workspaces_share_token_unique` ON `workspaces` (`share_token`);