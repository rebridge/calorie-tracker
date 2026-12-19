CREATE TABLE `steps` (
	`local_date` text PRIMARY KEY NOT NULL,
	`steps` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `settings` ADD `height_in` integer;