CREATE TABLE `group_invite` (
	`code` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`created_by` text NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	`used_count` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `group_invite_group_id_active_idx` ON `group_invite` (`group_id`) WHERE "group_invite"."revoked_at" is null;--> statement-breakpoint
CREATE TABLE `join_attempt` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `join_attempt_user_id_at_idx` ON `join_attempt` (`user_id`,`at`);--> statement-breakpoint
CREATE INDEX `join_attempt_at_idx` ON `join_attempt` (`at`);