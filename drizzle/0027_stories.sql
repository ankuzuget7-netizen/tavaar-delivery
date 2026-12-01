CREATE TABLE IF NOT EXISTS `stories` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(160) NOT NULL,
  `description` text,
  `ctaLabel` varchar(80),
  `ctaUrl` varchar(500),
  `status` enum('draft','published','archived') NOT NULL DEFAULT 'draft',
  `startsAt` timestamp NULL,
  `endsAt` timestamp NULL,
  `sortOrder` int NOT NULL DEFAULT 0,
  `createdByUserId` int NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `stories_status_dates` (`status`,`startsAt`,`endsAt`),
  CONSTRAINT `stories_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE NO ACTION
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `story_slides` (
  `id` int NOT NULL AUTO_INCREMENT,
  `storyId` int NOT NULL,
  `sortOrder` int NOT NULL DEFAULT 0,
  `mediaKind` enum('image','video') NOT NULL DEFAULT 'image',
  `contentType` varchar(80) NOT NULL,
  `storageKey` varchar(500) NOT NULL,
  `mediaUrl` varchar(600) NOT NULL,
  `caption` varchar(500),
  `durationMs` int NOT NULL DEFAULT 5000,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `story_slides_story_order` (`storyId`,`sortOrder`),
  CONSTRAINT `story_slides_storyId_stories_id_fk` FOREIGN KEY (`storyId`) REFERENCES `stories` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `story_views` (
  `id` int NOT NULL AUTO_INCREMENT,
  `storyId` int NOT NULL,
  `slideId` int,
  `userId` int,
  `viewerKey` varchar(128),
  `viewedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `story_views_story_viewed` (`storyId`,`viewedAt`),
  KEY `story_views_user` (`userId`,`storyId`),
  CONSTRAINT `story_views_storyId_stories_id_fk` FOREIGN KEY (`storyId`) REFERENCES `stories` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT `story_views_slideId_story_slides_id_fk` FOREIGN KEY (`slideId`) REFERENCES `story_slides` (`id`) ON DELETE SET NULL ON UPDATE NO ACTION,
  CONSTRAINT `story_views_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE NO ACTION
);
