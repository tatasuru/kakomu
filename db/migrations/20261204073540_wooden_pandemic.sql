CREATE TABLE `item_request` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`from_user_id` text,
	`to_user_id` text,
	`message` text,
	`item_count` integer NOT NULL,
	`accepted_by` text,
	`accepted_at` integer,
	`done_at` integer,
	`thanked_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`from_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`to_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`accepted_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `item_request_group_id_created_at_idx` ON `item_request` (`group_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `item` ADD `request_id` text REFERENCES item_request(id);--> statement-breakpoint
CREATE INDEX `item_request_id_idx` ON `item` (`request_id`);