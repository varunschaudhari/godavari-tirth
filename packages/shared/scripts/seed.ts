import { createDb } from "../src/db";
import { seedBase, seedDemoUsers } from "../src/server/seed";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL (see .env.example)");
const demo = process.argv.includes("--demo");
if (demo && process.env.NODE_ENV === "production") throw new Error("Demo logins are for local development only.");

const { db, close } = createDb(url, { max: 1 });
await seedBase(db);
console.info("Locations, packing materials, the 8 launch packs, prices and settings are in place.");
if (demo) {
  const made = await seedDemoUsers(db);
  if (made.length) {
    console.info("\nDemo logins (shown once; each must set a new password at first sign-in):");
    for (const m of made) console.info(`  ${m.name.padEnd(30)} ${m.login.padEnd(22)} password ${m.password}  PIN ${m.pin}`);
  } else console.info("Demo logins already exist.");
}
await close();
