CREATE TABLE "radar_obs" (
	"id" text PRIMARY KEY NOT NULL,
	"plot_id" text NOT NULL,
	"scene_id" text NOT NULL,
	"observed_on" date NOT NULL,
	"pass" text NOT NULL,
	"incidence" double precision NOT NULL,
	"pixels" integer NOT NULL,
	"vv" double precision NOT NULL,
	"vh" double precision NOT NULL,
	"ring_vv" double precision,
	"ring_vh" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "radar_scanned_to" date;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "radar_last_on" date;--> statement-breakpoint
ALTER TABLE "plot" ADD COLUMN "radar_error" text;--> statement-breakpoint
ALTER TABLE "radar_obs" ADD CONSTRAINT "radar_obs_plot_id_plot_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plot"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "radar_obs_plot_scene_uq" ON "radar_obs" USING btree ("plot_id","scene_id");--> statement-breakpoint
CREATE INDEX "radar_obs_plot_idx" ON "radar_obs" USING btree ("plot_id","observed_on");