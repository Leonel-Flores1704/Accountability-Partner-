-- Run against the appmovil database after creating it with utf8mb4.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `roles` (
  `id` int NOT NULL AUTO_INCREMENT,
  `role_name` varchar(50) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `role_id` int NOT NULL,
  `name` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `password` varchar(255) NOT NULL,
  `avatar_url` mediumtext DEFAULT NULL,
  `timezone` varchar(64) NOT NULL DEFAULT 'America/Mexico_City',
  `gender` enum('Masculino','Femenino') DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  KEY `role_id` (`role_id`),
  CONSTRAINT `users_ibfk_1` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `api_tokens` (
  `token_hash` char(64) NOT NULL,
  `user_id` int NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`token_hash`),
  KEY `idx_api_tokens_user_id` (`user_id`),
  KEY `idx_api_tokens_expires_at` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `habits` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `title` varchar(120) NOT NULL,
  `description` text DEFAULT NULL,
  `color` char(7) NOT NULL DEFAULT '#3880FF',
  `icon` varchar(50) NOT NULL DEFAULT 'checkmark-circle',
  `priority` enum('LOW','MEDIUM','HIGH','URGENT') NOT NULL DEFAULT 'MEDIUM',
  `type` enum('CHECK','TIMER') NOT NULL DEFAULT 'CHECK',
  `timer_duration` int DEFAULT NULL COMMENT 'segundos meta, solo si type = TIMER',
  `frequency_type` enum('DAILY','SPECIFIC_DAYS','ONCE') NOT NULL DEFAULT 'DAILY',
  `specific_days` longtext DEFAULT NULL COMMENT 'JSON, ej. [1,3,5] con 0=Dom ... 6=Sáb',
  `time_of_day` enum('MORNING','AFTERNOON','EVENING','ANY') NOT NULL DEFAULT 'ANY',
  `target_date` date DEFAULT NULL COMMENT 'solo si frequency_type = ONCE',
  `start_date` date NOT NULL,
  `reminder_time` time DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_habits_user_active` (`user_id`,`is_active`),
  CONSTRAINT `fk_habits_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_timer` CHECK (`type` = 'CHECK' or `timer_duration` > 0),
  CONSTRAINT `chk_once` CHECK (`frequency_type` <> 'ONCE' or `target_date` is not null)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `habit_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `habit_id` int NOT NULL,
  `date` date NOT NULL,
  `status` enum('PENDING','COMPLETED') NOT NULL DEFAULT 'PENDING',
  `progress_time` int NOT NULL DEFAULT 0,
  `completed_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_habit_date` (`habit_id`,`date`),
  KEY `idx_logs_date` (`date`),
  CONSTRAINT `fk_logs_habit` FOREIGN KEY (`habit_id`) REFERENCES `habits` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `ble_device_logs` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `device_name` varchar(150) NOT NULL DEFAULT 'Dispositivo Desconocido',
  `device_mac` varchar(50) NOT NULL,
  `rssi` int NOT NULL,
  `scanned_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_user_mac` (`user_id`,`device_mac`),
  KEY `idx_scanned_at` (`scanned_at`),
  CONSTRAINT `fk_ble_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO roles (id, role_name) VALUES (1, 'admin'), (2, 'user');
