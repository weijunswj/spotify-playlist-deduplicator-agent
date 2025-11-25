CREATE TABLE `concerts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`jobId` int NOT NULL,
	`artist` text NOT NULL,
	`date` varchar(32) NOT NULL,
	`venue` text NOT NULL,
	`city` text NOT NULL,
	`ticketLink` text,
	`source` varchar(32) NOT NULL,
	CONSTRAINT `concerts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`playlistUrl` text NOT NULL,
	`playlistName` text,
	`status` enum('pending','analyzing','searching_concerts','creating_playlist','completed','failed') NOT NULL DEFAULT 'pending',
	`removeUnavailable` int NOT NULL DEFAULT 0,
	`countryCode` varchar(2) NOT NULL,
	`useTicketmaster` int NOT NULL DEFAULT 0,
	`originalCount` int,
	`finalCount` int,
	`duplicatesRemoved` int,
	`unavailableCount` int,
	`concertsFound` int,
	`cleanedPlaylistUrl` text,
	`cleanedPlaylistId` text,
	`errorMessage` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `jobs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tracks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`jobId` int NOT NULL,
	`trackId` varchar(64) NOT NULL,
	`name` text NOT NULL,
	`artist` text NOT NULL,
	`album` text NOT NULL,
	`addedAt` timestamp NOT NULL,
	`isAvailable` int NOT NULL,
	`albumType` varchar(32),
	`kept` int NOT NULL,
	`reason` varchar(64),
	CONSTRAINT `tracks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `concerts` ADD CONSTRAINT `concerts_jobId_jobs_id_fk` FOREIGN KEY (`jobId`) REFERENCES `jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `jobs` ADD CONSTRAINT `jobs_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tracks` ADD CONSTRAINT `tracks_jobId_jobs_id_fk` FOREIGN KEY (`jobId`) REFERENCES `jobs`(`id`) ON DELETE no action ON UPDATE no action;