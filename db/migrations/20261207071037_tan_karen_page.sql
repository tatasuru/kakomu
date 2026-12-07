CREATE TABLE `dinner` (
	`group_id` text NOT NULL,
	`day` text NOT NULL,
	`dish_name` text NOT NULL,
	`dish_key` text NOT NULL,
	`servings` integer NOT NULL,
	`dish_log_id` text,
	`decided_by` text,
	`decided_at` integer NOT NULL,
	PRIMARY KEY(`group_id`, `day`),
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`decided_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
ALTER TABLE `dish_log` ADD `canceled_at` integer;--> statement-breakpoint
ALTER TABLE `item_add` ADD `dish_log_id` text;