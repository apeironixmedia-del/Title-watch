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

/** On Vercel, trust the production, branch and deployment URLs so previews can sign in too. */
const https = (h?: string) => (h ? `https://${h}` : undefined);
const vercelOrigins = [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL]
  .map(https).filter((o): o is string => Boolean(o));
/** Every address the live site answers on (comma separated), e.g. the vercel.app aliases and a custom domain. */
const extraOrigins = (process.env.TRUSTED_ORIGINS ?? "")
  .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
const baseURL = process.env.BETTER_AUTH_URL
  || (process.env.VERCEL_ENV === "production" ? https(process.env.VERCEL_PROJECT_PRODUCTION_URL) : undefined)
  || https(process.env.VERCEL_BRANCH_URL) || https(process.env.VERCEL_URL) || brand.url;

export const auth = betterAuth({
  appName: brand.name,
  baseURL,
  trustedOrigins: [brand.url, ...vercelOrigins, ...extraOrigins],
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
