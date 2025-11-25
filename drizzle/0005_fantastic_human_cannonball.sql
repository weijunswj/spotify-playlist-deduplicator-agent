ALTER TABLE `jobs` ADD `duplicatePreference` enum('featured','solo','album') DEFAULT 'featured' NOT NULL;--> statement-breakpoint
ALTER TABLE `tracks` ADD `artistCount` int;--> statement-breakpoint
ALTER TABLE `tracks` ADD `removalDetails` text;