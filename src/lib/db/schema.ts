import {
  pgTable, text, timestamp, boolean, integer, doublePrecision, jsonb, date, uniqueIndex, index, pgEnum,
} from "drizzle-orm/pg-core";

/* ---------------- Auth (Better Auth core tables) ---------------- */
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("owner"), // owner | operator | admin
  phone: text("phone"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("session_user_idx").on(t.userId)]);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("account_user_idx").on(t.userId)]);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------------- Product ---------------- */
export const plotStatus = pgEnum("plot_status", ["none", "clear", "watch", "alert"]);
export const checkLevel = pgEnum("check_level", ["clear", "watch", "alert"]);

export const plot = pgTable("plot", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  location: text("location"),            // "Lagos, Ibeju-Lekki"
  titleType: text("title_type"),
  titleNo: text("title_no"),
  surveyNo: text("survey_no"),
  notes: text("notes"),
  crs: text("crs"),
  rawCoords: text("raw_coords"),
  boundary: jsonb("boundary").$type<[number, number][]>().notNull().default([]),
  centerLat: doublePrecision("center_lat"),
  centerLng: doublePrecision("center_lng"),
  areaM2: doublePrecision("area_m2"),
  checkEveryDays: integer("check_every_days").notNull().default(30),
  status: plotStatus("status").notNull().default("none"),
  lastCheckedOn: date("last_checked_on"),
  active: boolean("active").notNull().default(true),
  // Build tracking: "protect" watches for encroachment, "build" follows the owner's own construction.
  purpose: text("purpose").notNull().default("protect"),
  storeys: integer("storeys").notNull().default(1),
  contractorName: text("contractor_name"),
  contractorPhone: text("contractor_phone"),
  buildStart: date("build_start"),
  buildTargetEnd: date("build_target_end"),
  claimedStage: text("claimed_stage"),        // what the contractor says is done
  claimedOn: date("claimed_on"),
  claimedAmount: integer("claimed_amount"),   // naira being requested for that stage, optional
  stallMonths: integer("stall_months").notNull().default(4),
  stallNotifiedOn: date("stall_notified_on"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("plot_owner_idx").on(t.ownerId)]);

export const imageryVersion = pgTable("imagery_version", {
  id: text("id").primaryKey(),
  plotId: text("plot_id").notNull().references(() => plot.id, { onDelete: "cascade" }),
  releaseNum: integer("release_num").notNull(),
  releaseDate: date("release_date"),
  capturedDate: date("captured_date"),
  source: text("source"),
  resolution: text("resolution"),
  foundAt: timestamp("found_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("imagery_plot_release_uq").on(t.plotId, t.releaseNum)]);

export const check = pgTable("check", {
  id: text("id").primaryKey(),
  plotId: text("plot_id").notNull().references(() => plot.id, { onDelete: "cascade" }),
  operatorId: text("operator_id").references(() => user.id, { onDelete: "set null" }),
  checkedOn: date("checked_on").notNull(),
  finding: text("finding").notNull(),
  level: checkLevel("level").notNull(),
  note: text("note"),
  beforeRelease: integer("before_release"),
  afterRelease: integer("after_release"),
  beforeLabel: text("before_label"),
  afterLabel: text("after_label"),
  afterImageDate: date("after_image_date"), // capture date of the newest image looked at
  stage: text("stage"),                     // build stage seen (build plots only)
  visibleToOwner: boolean("visible_to_owner").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("check_plot_idx").on(t.plotId)]);

export const referral = pgTable("referral", {
  id: text("id").primaryKey(),
  plotId: text("plot_id").notNull().references(() => plot.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  partner: text("partner").notNull(),
  note: text("note"),
  status: text("status").notNull().default("Requested"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const document = pgTable("document", {
  id: text("id").primaryKey(),
  plotId: text("plot_id").notNull().references(() => plot.id, { onDelete: "cascade" }),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  fileName: text("file_name").notNull(),
  blobPath: text("blob_path").notNull(),
  blobUrl: text("blob_url").notNull(),
  size: integer("size"),
  contentType: text("content_type"),
  takenOn: date("taken_on"),   // site photos: when the photo was taken
  caption: text("caption"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("document_plot_idx").on(t.plotId)]);

export const lead = pgTable("lead", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  location: text("location"),
  plots: integer("plots"),
  message: text("message"),
  status: text("status").notNull().default("New"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Key/value settings for the operator (partner contacts, business WhatsApp). */
export const setting = pgTable("setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export type Plot = typeof plot.$inferSelect;
export type Check = typeof check.$inferSelect;
export type ImageryVersion = typeof imageryVersion.$inferSelect;
export type Doc = typeof document.$inferSelect;
export type Lead = typeof lead.$inferSelect;
export type Referral = typeof referral.$inferSelect;
