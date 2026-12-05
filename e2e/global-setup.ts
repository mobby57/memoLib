import { E2E_DATABASE_URL } from "./e2e-env";
import { execSync } from "node:child_process";
export default async function globalSetup() {
  if (process.env.E2E_SKIP_SETUP === "1") return;
  
  const e2eDbUrl = E2E_DATABASE_URL; // valide par assertE2eTarget (jamais process.env.DATABASE_URL)
  
  // 1. Run database migrations
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: e2eDbUrl },
  });
  
  // 2. Seed E2E database (local users)
  execSync("npx tsx prisma/seed-e2e.ts", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: e2eDbUrl },
  });
  
  // 3. Create/ensure test user in Clerk
  try {
    console.log("\n📋 Setting up Clerk test user...");
    execSync("node setup-e2e-clerk-user.js", {
      stdio: "inherit",
      cwd: process.cwd(),
    });
  } catch (error) {
    console.warn("⚠️  Could not create Clerk test user (Clerk may be unavailable or key expired):", error.message);
    console.log("   Tests will continue, but Clerk auth may fail.\n");
  }
}