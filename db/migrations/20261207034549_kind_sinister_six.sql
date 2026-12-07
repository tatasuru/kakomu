CREATE TABLE `dish_recipe` (
	`group_id` text NOT NULL,
	`dish_key` text NOT NULL,
	`servings` integer NOT NULL,
	`recipe` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`group_id`, `dish_key`, `servings`),
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `recipe_count` integer DEFAULT 0 NOT NULL;