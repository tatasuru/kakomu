CREATE TABLE `dinner_ask` (
	`group_id` text NOT NULL,
	`day` text NOT NULL,
	`dishes` text NOT NULL,
	`asked_by` text,
	`asked_at` integer NOT NULL,
	`announced_key` text,
	PRIMARY KEY(`group_id`, `day`),
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`asked_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `dinner_vote` (
	`group_id` text NOT NULL,
	`day` text NOT NULL,
	`user_id` text NOT NULL,
	`dish_key` text NOT NULL,
	`voted_at` integer NOT NULL,
	PRIMARY KEY(`group_id`, `day`, `user_id`),
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
