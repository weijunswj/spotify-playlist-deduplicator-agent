ALTER TABLE `jobs` ADD `retryCount` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs` ADD `maxRetries` int DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs` ADD `nextRetryAt` timestamp;--> statement-breakpoint
ALTER TABLE `jobs` ADD `lastError` text;