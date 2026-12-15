CREATE TABLE "sat_obs" (
	"id" text PRIMARY KEY NOT NULL,
	"plot_id" text NOT NULL,
	"scene_id" text NOT NULL,
	"observed_on" date NOT NULL,
	"pixels" integer NOT NULL,
	"clear_frac" double precision NOT NULL,
	"ndvi" double precision NOT NULL,
	"ndbi" double precision NOT NULL,
	"red" double precision NOT NULL,
	"water" double precision NOT NULL,
	"ring_ndvi" double precision,
	"ring_ndbi" double precision,
	"ring_red" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "sat_tile" text;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "sat_scanned_to" date;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "sat_last_scan_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "sat_last_clear_on" date;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "sat_baseline_from" date;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "sat_flag" text;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "sat_flag_detail" text;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "sat_flag_since" date;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "sat_flag_on" date;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "sat_error" text;--> statement-breakpoint
ALTER TABLE "sat_obs" ADD CONSTRAINT "sat_obs_plot_id_plot_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plot"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sat_obs_plot_scene_uq" ON "sat_obs" USING btree ("plot_id","scene_id");--> statement-breakpoint
CREATE INDEX "sat_obs_plot_idx" ON "sat_obs" USING btree ("plot_id","observed_on");