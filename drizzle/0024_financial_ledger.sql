CREATE TABLE `financial_ledger` (
  `id` int AUTO_INCREMENT NOT NULL,
  `orderId` int NOT NULL,
  `restaurantId` int NOT NULL,
  `account` enum('restaurant','platform') NOT NULL,
  `type` enum('order_revenue','platform_commission','refund','payout','adjustment') NOT NULL,
  `amountKopecks` int NOT NULL,
  `status` enum('pending','posted','voided') NOT NULL DEFAULT 'pending',
  `currency` varchar(3) NOT NULL DEFAULT 'RUB',
  `sourceKey` varchar(160) NOT NULL,
  `description` varchar(500),
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE now(),
  CONSTRAINT `financial_ledger_id` PRIMARY KEY(`id`),
  CONSTRAINT `financial_ledger_source_key` UNIQUE(`sourceKey`),
  CONSTRAINT `financial_ledger_order_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE CASCADE,
  CONSTRAINT `financial_ledger_restaurant_fk` FOREIGN KEY (`restaurantId`) REFERENCES `restaurants`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `financial_ledger_restaurant_status` ON `financial_ledger` (`restaurantId`,`status`);
--> statement-breakpoint
CREATE INDEX `financial_ledger_order_status` ON `financial_ledger` (`orderId`,`status`);
