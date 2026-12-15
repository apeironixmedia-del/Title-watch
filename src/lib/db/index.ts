import "server-only";
import { drizzle as drizzlePg, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

type DB = PostgresJsDatabase<typeof schema>;

/**
 * On Neon (production) each query is one HTTPS request through Neon's serverless driver.
 * There is no long-lived socket, so frozen serverless instances and a sleeping free-tier
 * database can't leave a dead connection behind (that caused login timeouts with TCP).
 * The app uses no transactions, which this driver doesn't support.
 * Elsewhere (local Postgres) a small postgres.js pool is used.
 */
function connect(): DB {
  if (/\.neon\.tech\b/.test(url!) && process.env.DB_DRIVER !== "tcp") {
    return drizzleNeon(neon(url!), { schema }) as unknown as DB;
  }
  const g = globalThis as unknown as { pg?: ReturnType<typeof postgres> };
  const client = g.pg ?? postgres(url!, { max: 5, prepare: false, idle_timeout: 20, max_lifetime: 60 * 10, connect_timeout: 15 });
  if (process.env.NODE_ENV !== "production") g.pg = client;
  return drizzlePg(client, { schema });
}

export const db = connect();
export { schema };
