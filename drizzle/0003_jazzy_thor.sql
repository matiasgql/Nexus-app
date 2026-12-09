ALTER TABLE `finance_accounts` ADD `closing_day` integer;--> statement-breakpoint
ALTER TABLE `finance_accounts` ADD `due_day` integer;--> statement-breakpoint
ALTER TABLE `finance_accounts` ADD `credit_limit` real;--> statement-breakpoint
ALTER TABLE `finance_accounts` ADD `default_pay_from_account_id` text;--> statement-breakpoint
ALTER TABLE `finance_recurring` ADD `type` text DEFAULT 'expense' NOT NULL;--> statement-breakpoint
ALTER TABLE `finance_transactions` ADD `billing_month` text;--> statement-breakpoint
ALTER TABLE `finance_transactions` ADD `is_paid` integer DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_fin_tx_user_billing` ON `finance_transactions` (`user_id`,`billing_month`);--> statement-breakpoint
ALTER TABLE `subtasks` ADD `type` text DEFAULT 'expense' NOT NULL;--> statement-breakpoint
ALTER TABLE `time_blocks` ADD `type` text DEFAULT 'expense' NOT NULL;