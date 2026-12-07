CREATE TABLE `dinner_notice` (
	`group_id` text NOT NULL,
	`day` text NOT NULL,
	`dish_key` text NOT NULL,
	PRIMARY KEY(`group_id`, `day`),
	FOREIGN KEY (`group_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
