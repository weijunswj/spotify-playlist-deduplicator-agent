CREATE TABLE `spotify_tokens` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`accessToken` text NOT NULL,
	`refreshToken` text,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`deleteAt` timestamp NOT NULL,
	CONSTRAINT `spotify_tokens_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `spotify_tokens` ADD CONSTRAINT `spotify_tokens_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;