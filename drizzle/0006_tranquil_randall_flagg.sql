CREATE TABLE `food_plates` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`recipe_id` text,
	`photo_id` text,
	`meal_type` text DEFAULT 'almuerzo' NOT NULL,
	`context` text DEFAULT 'casa' NOT NULL,
	`eaten_at` text NOT NULL,
	`date` text NOT NULL,
	`notes` text,
	`is_favorite` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_food_plates_user_date` ON `food_plates` (`user_id`,`date`);--> statement-breakpoint
CREATE TABLE `grocery_items` (
	`id` text PRIMARY KEY NOT NULL,
	`list_id` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`quantity` text,
	`aisle` text DEFAULT 'otros' NOT NULL,
	`checked` integer DEFAULT false NOT NULL,
	`source_recipe_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`list_id`) REFERENCES `grocery_lists`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_grocery_items_user_list` ON `grocery_items` (`user_id`,`list_id`);--> statement-breakpoint
CREATE TABLE `grocery_lists` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_grocery_lists_user_archived` ON `grocery_lists` (`user_id`,`archived`);--> statement-breakpoint
CREATE TABLE `meal_menu_items` (
	`id` text PRIMARY KEY NOT NULL,
	`menu_id` text NOT NULL,
	`user_id` text NOT NULL,
	`day_of_week` integer,
	`date` text,
	`meal_slot` text DEFAULT 'almuerzo' NOT NULL,
	`recipe_id` text,
	`custom_title` text NOT NULL,
	`servings` integer DEFAULT 2 NOT NULL,
	`done` integer DEFAULT false NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`menu_id`) REFERENCES `meal_menus`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_meal_menu_items_user_menu` ON `meal_menu_items` (`user_id`,`menu_id`);--> statement-breakpoint
CREATE TABLE `meal_menus` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text DEFAULT 'weekly' NOT NULL,
	`start_date` text,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_meal_menus_user_archived` ON `meal_menus` (`user_id`,`archived`);--> statement-breakpoint
CREATE TABLE `media_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`mime_type` text NOT NULL,
	`data_base64` text NOT NULL,
	`width` integer,
	`height` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_media_assets_user_id` ON `media_assets` (`user_id`,`id`);--> statement-breakpoint
CREATE TABLE `recipes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`photo_id` text,
	`category` text DEFAULT 'almuerzo' NOT NULL,
	`prep_minutes` integer,
	`cook_minutes` integer,
	`servings` integer DEFAULT 2 NOT NULL,
	`ingredients_json` text DEFAULT '[]' NOT NULL,
	`steps_json` text DEFAULT '[]' NOT NULL,
	`source_url` text,
	`is_favorite` integer DEFAULT false NOT NULL,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_recipes_user_category` ON `recipes` (`user_id`,`category`);