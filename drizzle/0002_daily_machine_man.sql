ALTER TABLE `finance_recurring` ADD `project_id` text REFERENCES projects(id);--> statement-breakpoint
ALTER TABLE `finance_transactions` ADD `project_id` text REFERENCES projects(id);