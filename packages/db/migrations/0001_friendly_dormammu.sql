ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_unique" UNIQUE("id","restaurant_id");--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_tenant_id_unique" UNIQUE("id","restaurant_id");--> statement-breakpoint
ALTER TABLE "order_history" ADD CONSTRAINT "history_order_tenant_fk" FOREIGN KEY ("order_id","restaurant_id") REFERENCES "public"."orders"("id","restaurant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_quote_tenant_fk" FOREIGN KEY ("quote_id","restaurant_id") REFERENCES "public"."quotes"("id","restaurant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_history" ADD CONSTRAINT "history_order_version_unique" UNIQUE("order_id","version");--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_price_nonnegative" CHECK ("menu_items"."price_cents" >= 0);--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_version_positive" CHECK ("menu_items"."version" > 0);--> statement-breakpoint
ALTER TABLE "order_history" ADD CONSTRAINT "history_version_positive" CHECK ("order_history"."version" > 0);--> statement-breakpoint
ALTER TABLE "order_history" ADD CONSTRAINT "history_status_valid" CHECK ("order_history"."toStatus" in ('pending','accepted','preparing','ready','completed','cancelled','rejected') and ("order_history"."fromStatus" is null or "order_history"."fromStatus" in ('pending','accepted','preparing','ready','completed','cancelled','rejected')));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_version_positive" CHECK ("orders"."version" > 0);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_status_valid" CHECK ("orders"."status" in ('pending','accepted','preparing','ready','completed','cancelled','rejected'));--> statement-breakpoint
ALTER TABLE "restaurants" ADD CONSTRAINT "restaurant_version_positive" CHECK ("restaurants"."version" > 0);
