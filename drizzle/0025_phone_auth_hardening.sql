ALTER TABLE `phone_auth_challenges`
  ADD COLUMN `flowTokenHash` varchar(64),
  ADD COLUMN `requestIpHash` varchar(64),
  ADD COLUMN `requestSessionHash` varchar(64);
--> statement-breakpoint
CREATE TABLE `auth_security_events` (
  `id` int AUTO_INCREMENT NOT NULL,
  `actorUserId` int,
  `action` varchar(120) NOT NULL,
  `phoneHash` varchar(64),
  `phoneMasked` varchar(32),
  `ipHash` varchar(64),
  `sessionHash` varchar(64),
  `success` int NOT NULL DEFAULT 0,
  `metadata` text,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `auth_security_events_id` PRIMARY KEY(`id`),
  CONSTRAINT `auth_security_events_actor_fk` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE INDEX `phone_auth_challenges_ip_created` ON `phone_auth_challenges` (`requestIpHash`,`createdAt`);
--> statement-breakpoint
CREATE INDEX `phone_auth_challenges_session_created` ON `phone_auth_challenges` (`requestSessionHash`,`createdAt`);
--> statement-breakpoint
CREATE INDEX `auth_security_events_action_created` ON `auth_security_events` (`action`,`createdAt`);
