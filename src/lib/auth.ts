import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db, schema } from "./db";
import { sendEmail } from "./email";
import { brand } from "./brand";

/** Emails listed here become admins on sign-up (comma separated). */
const adminEmails = (process.env.ADMIN_EMAILS ?? "")
  .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

export const auth = betterAuth({
  appName: brand.name,
  baseURL: process.env.BETTER_AUTH_URL ?? brand.url,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail(user.email, `Reset your ${brand.name} password`,
        `Hello ${user.name},\n\nUse this link to set a new password. It expires in one hour.\n\n${url}\n\nIf you did not ask for this, ignore this email.`);
    },
  },
  user: {
    additionalFields: {
      role: { type: "string", defaultValue: "owner", input: false },
      phone: { type: "string", required: false },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (u) => ({
          data: { ...u, role: adminEmails.includes(u.email.toLowerCase()) ? "admin" : "owner" },
        }),
      },
    },
  },
  plugins: [nextCookies()],
});

export type SessionUser = typeof auth.$Infer.Session.user;
