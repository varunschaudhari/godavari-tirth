import "server-only";
import { createDb, type Db } from "@gt/shared/db";

declare global {
  var __gtDb: { db: Db; close: () => Promise<void> } | undefined;
}

/** One connection pool per server process (kept across hot reloads in dev). */
export function db(): Db {
  if (!globalThis.__gtDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    globalThis.__gtDb = createDb(url);
  }
  return globalThis.__gtDb.db;
}
