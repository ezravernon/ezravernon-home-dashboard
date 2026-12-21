// Applies database migrations during the Vercel build. Skipped when no DATABASE_URL
// is set (local dev migrates its embedded database automatically).
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

if (!process.env.DATABASE_URL) {
  console.log("[migrate] DATABASE_URL not set, skipping");
} else {
  const db = drizzle(neon(process.env.DATABASE_URL));
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("[migrate] done");
}
