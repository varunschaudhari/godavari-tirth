import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "../src/db";
import * as schema from "../src/db/schema";
import { MIGRATIONS_FOLDER } from "../src/server/migrate";
import { seedBase } from "../src/server/seed";

/** A fresh in-memory Postgres (PGlite) with all migrations applied. */
export async function testDb(opts: { seed?: boolean } = {}) {
  const client = new PGlite();
  const raw = drizzle(client, { schema });
  await migrate(raw, { migrationsFolder: MIGRATIONS_FOLDER });
  const db = raw as unknown as Db;
  if (opts.seed) await seedBase(db);
  return { db, close: () => client.close() };
}
