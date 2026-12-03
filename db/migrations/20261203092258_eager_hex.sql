CREATE TABLE `ai_user_usage` (
	`user_id` text NOT NULL,
	`month` text NOT NULL,
	`dish_count` integer NOT NULL,
	PRIMARY KEY(`user_id`, `month`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `dish_cache` (
	`cache_key` text PRIMARY KEY NOT NULL,
	`result` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `dish_log` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`dish_name` text NOT NULL,
	`dish_key` text NOT NULL,
	`servings` integer NOT NULL,
	`item_count` integer NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `dish_log_group_id_created_at_idx` ON `dish_log` (`group_id`,`created_at`);