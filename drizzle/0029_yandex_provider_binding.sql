ALTER TABLE `auth_provider_bindings`
  MODIFY COLUMN `channel` enum('telegram','max','yandex') NOT NULL;
