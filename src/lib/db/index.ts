import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// One small pool per server instance. `prepare: false` keeps it compatible with poolers (Neon/PgBouncer).
// Idle connections are closed quickly: serverless instances freeze between requests and the free
// Neon database sleeps, so a socket kept from before can be dead when the instance wakes.
const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres> };
const client = globalForDb.pg ?? postgres(url, { max: 5, prepare: false, idle_timeout: 20, max_lifetime: 60 * 10, connect_timeout: 15 });
if (process.env.NODE_ENV !== "production") globalForDb.pg = client;

export const db = drizzle(client, { schema });
export { schema };
