CREATE TABLE `item_add` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`item_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `item_memory` (
	`group_id` text NOT NULL,
	`name_key` text NOT NULL,
	`display_name` text NOT NULL,
	`store_id` text,
	`quantity` real NOT NULL,
	`unit` text NOT NULL,
	`source` text NOT NULL,
	`use_count` integer NOT NULL,
	`last_used_at` integer NOT NULL,
	PRIMARY KEY(`group_id`, `name_key`),
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`store_id`) REFERENCES `store`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `item` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`quantity` real NOT NULL,
	`unit` text NOT NULL,
	`store_id` text,
	`status` text NOT NULL,
	`dish_name` text,
	`assigned_by` text NOT NULL,
	`added_by` text,
	`added_at` integer NOT NULL,
	`purchased_by` text,
	`purchased_at` integer,
	`deleted_at` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`store_id`) REFERENCES `store`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`added_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`purchased_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `item_group_id_status_deleted_at_idx` ON `item` (`group_id`,`status`,`deleted_at`);--> statement-breakpoint
CREATE INDEX `item_group_id_purchased_at_idx` ON `item` (`group_id`,`purchased_at`);--> statement-breakpoint
CREATE INDEX `item_group_id_name_key_unit_status_idx` ON `item` (`group_id`,`name_key`,`unit`,`status`);