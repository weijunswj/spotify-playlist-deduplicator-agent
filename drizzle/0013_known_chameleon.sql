DROP TABLE `concerts`;--> statement-breakpoint
ALTER TABLE `jobs` MODIFY COLUMN `status` enum('pending','analyzing','creating_playlist','completed','failed') NOT NULL DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE `jobs` DROP COLUMN `countryCode`;--> statement-breakpoint
ALTER TABLE `jobs` DROP COLUMN `useTicketmaster`;--> statement-breakpoint
ALTER TABLE `jobs` DROP COLUMN `exportToSheets`;--> statement-breakpoint
ALTER TABLE `jobs` DROP COLUMN `keepLive`;--> statement-breakpoint
ALTER TABLE `jobs` DROP COLUMN `keepFeatured`;--> statement-breakpoint
ALTER TABLE `jobs` DROP COLUMN `keepRemix`;--> statement-breakpoint
ALTER TABLE `jobs` DROP COLUMN `concertsFound`;