const DEFAULT_E2E_URL = "postgresql://postgres:postgres@127.0.0.1:55432/memolib_e2e";

export const E2E_DATABASE_URL: string = process.env.E2E_DATABASE_URL ?? DEFAULT_E2E_URL;

function assertE2eTarget(url: string): void {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error("E2E: URL de base illisible, arret par securite.");
  }
  const db = u.pathname.replace(/^\//, "");
  if (u.hostname !== "127.0.0.1" || u.port !== "55432" || db !== "memolib_e2e") {
    throw new Error(`E2E: cible refusee (${u.hostname}:${u.port}/${db}). Attendu: 127.0.0.1:55432/memolib_e2e.`);
  }
}

assertE2eTarget(E2E_DATABASE_URL);