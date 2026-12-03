CREATE TABLE `ai_usage` (
	`group_id` text NOT NULL,
	`month` text NOT NULL,
	`dish_count` integer NOT NULL,
	`classify_count` integer NOT NULL,
	`classify_day` text,
	`classify_day_count` integer NOT NULL,
	PRIMARY KEY(`group_id`, `month`)
);
