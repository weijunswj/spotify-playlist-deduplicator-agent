ALTER TABLE `jobs` ADD `slowMode` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs` ADD `delaySeconds` int DEFAULT 1 NOT NULL;