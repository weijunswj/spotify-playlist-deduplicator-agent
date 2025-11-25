ALTER TABLE `jobs` ADD `keepLive` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs` ADD `keepFeatured` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs` ADD `keepRemix` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs` DROP COLUMN `duplicatePreference`;