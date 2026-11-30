ALTER TABLE `orders`
  MODIFY COLUMN `paymentMethod` enum('cash','online') NOT NULL DEFAULT 'cash',
  ADD COLUMN `paymentStatus` enum('not_required','pending','authorized','paid','failed','cancelled','refunded') NOT NULL DEFAULT 'not_required';
--> statement-breakpoint
CREATE TABLE `payments` (
  `id` int AUTO_INCREMENT NOT NULL,
  `orderId` int NOT NULL,
  `restaurantId` int NOT NULL,
  `provider` varchar(64) NOT NULL,
  `providerPaymentId` varchar(160),
  `idempotencyKey` varchar(128) NOT NULL,
  `amountKopecks` int NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'RUB',
  `status` enum('pending','authorized','paid','failed','cancelled','refunded') NOT NULL DEFAULT 'pending',
  `rawMetadata` text,
  `paidAt` timestamp NULL,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE now(),
  CONSTRAINT `payments_id` PRIMARY KEY(`id`),
  CONSTRAINT `payments_order_unique` UNIQUE(`orderId`),
  CONSTRAINT `payments_provider_payment_unique` UNIQUE(`providerPaymentId`),
  CONSTRAINT `payments_idempotency_unique` UNIQUE(`idempotencyKey`),
  CONSTRAINT `payments_restaurant_order` UNIQUE(`restaurantId`,`orderId`),
  CONSTRAINT `payments_order_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE CASCADE,
  CONSTRAINT `payments_restaurant_fk` FOREIGN KEY (`restaurantId`) REFERENCES `restaurants`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `payment_events` (
  `id` int AUTO_INCREMENT NOT NULL,
  `provider` varchar(64) NOT NULL,
  `providerEventId` varchar(160) NOT NULL,
  `providerPaymentId` varchar(160),
  `orderId` int,
  `restaurantId` int,
  `eventType` varchar(80) NOT NULL,
  `payload` text NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `payment_events_id` PRIMARY KEY(`id`),
  CONSTRAINT `payment_events_provider_event` UNIQUE(`provider`,`providerEventId`),
  CONSTRAINT `payment_events_order_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE SET NULL,
  CONSTRAINT `payment_events_restaurant_fk` FOREIGN KEY (`restaurantId`) REFERENCES `restaurants`(`id`) ON DELETE SET NULL
);
