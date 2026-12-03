ALTER TABLE `orders`
  MODIFY COLUMN `paymentMethod` enum('cash','card_on_delivery','online') NOT NULL DEFAULT 'cash';
