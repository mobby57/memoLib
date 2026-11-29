import { execSync } from "node:child_process";
export default async function globalSetup() {
  if (process.env.E2E_SKIP_SETUP === "1") return;
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/memolib_e2e" },
  });
}