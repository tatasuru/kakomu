CREATE TABLE `email_quota` (
	`day` text PRIMARY KEY NOT NULL,
	`sent_count` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `login_code_send` (
	`id` text PRIMARY KEY NOT NULL,
	`email_hash` text NOT NULL,
	`ip` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `login_code_send_email_hash_created_at_idx` ON `login_code_send` (`email_hash`,`created_at`);--> statement-breakpoint
CREATE INDEX `login_code_send_ip_created_at_idx` ON `login_code_send` (`ip`,`created_at`);