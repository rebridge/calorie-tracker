-- Burns become one end-of-day total per day. Days that had several workouts keep their sum, stamped with the latest entry's time.
CREATE TABLE `__new_burns` (
	`local_date` text PRIMARY KEY NOT NULL,
	`calories` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_burns`("local_date", "calories", "created_at") SELECT "local_date", sum("calories"), max("created_at") FROM `burns` GROUP BY "local_date";--> statement-breakpoint
DROP TABLE `burns`;--> statement-breakpoint
ALTER TABLE `__new_burns` RENAME TO `burns`;
