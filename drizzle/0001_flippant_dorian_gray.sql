CREATE TABLE `finance_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text DEFAULT 'bank' NOT NULL,
	`currency` text DEFAULT 'ARS' NOT NULL,
	`initial_balance` real DEFAULT 0 NOT NULL,
	`color` text DEFAULT '#0A84FF' NOT NULL,
	`icon` text DEFAULT 'wallet' NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_fin_accounts_user` ON `finance_accounts` (`user_id`);--> statement-breakpoint
CREATE TABLE `finance_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text DEFAULT 'expense' NOT NULL,
	`color` text DEFAULT '#0A84FF' NOT NULL,
	`icon` text DEFAULT 'tag' NOT NULL,
	`budget_limit` real,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_fin_categories_user` ON `finance_categories` (`user_id`);--> statement-breakpoint
CREATE TABLE `finance_recurring` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`amount` real NOT NULL,
	`currency` text DEFAULT 'ARS' NOT NULL,
	`account_id` text NOT NULL,
	`category_id` text,
	`frequency` text DEFAULT 'monthly' NOT NULL,
	`next_due_date` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `finance_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `finance_categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_fin_recurring_user_due` ON `finance_recurring` (`user_id`,`next_due_date`);--> statement-breakpoint
CREATE TABLE `finance_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`amount` real NOT NULL,
	`currency` text DEFAULT 'ARS' NOT NULL,
	`account_id` text NOT NULL,
	`to_account_id` text,
	`category_id` text,
	`title` text NOT NULL,
	`notes` text,
	`payment_method` text DEFAULT 'debit' NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`date` text NOT NULL,
	`installment_group_id` text,
	`installment_current` integer,
	`installment_total` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `finance_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`to_account_id`) REFERENCES `finance_accounts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`category_id`) REFERENCES `finance_categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_fin_tx_user_date` ON `finance_transactions` (`user_id`,`date`);--> statement-breakpoint
CREATE INDEX `idx_fin_tx_user_account` ON `finance_transactions` (`user_id`,`account_id`);--> statement-breakpoint
CREATE INDEX `idx_fin_tx_user_category` ON `finance_transactions` (`user_id`,`category_id`);--> statement-breakpoint
ALTER TABLE `users` ADD `theme_mode` text DEFAULT 'dark' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `accent_color` text DEFAULT '#0A84FF' NOT NULL;