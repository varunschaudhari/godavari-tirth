import { fileURLToPath } from "node:url";
import path from "node:path";

/** Absolute path of the Drizzle migrations folder. */
export const MIGRATIONS_FOLDER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../drizzle");
