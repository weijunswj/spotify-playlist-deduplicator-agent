CREATE TABLE `error_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`jobId` int NOT NULL,
	`trackNumber` int,
	`errorType` varchar(64) NOT NULL,
	`errorMessage` text,
	`retryAttempt` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `error_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `error_logs` ADD CONSTRAINT `error_logs_jobId_jobs_id_fk` FOREIGN KEY (`jobId`) REFERENCES `jobs`(`id`) ON DELETE no action ON UPDATE no action;