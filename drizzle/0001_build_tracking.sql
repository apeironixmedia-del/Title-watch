ALTER TABLE "check" ADD COLUMN "after_image_date" date;--> statement-breakpoint
ALTER TABLE "check" ADD COLUMN "stage" text;--> statement-breakpoint
ALTER TABLE "document" ADD COLUMN "taken_on" date;--> statement-breakpoint
ALTER TABLE "document" ADD COLUMN "caption" text;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "purpose" text DEFAULT 'protect' NOT NULL;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "storeys" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "contractor_name" text;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "contractor_phone" text;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "build_start" date;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "build_target_end" date;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "claimed_stage" text;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "claimed_on" date;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "claimed_amount" integer;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "stall_months" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "stall_notified_on" date;