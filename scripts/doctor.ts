import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ci = process.argv.slice(2).includes("--ci");
const useColor = !ci;

const green = (text: string): string => (useColor ? `\x1b[32m${text}\x1b[0m` : text);
const red = (text: string): string => (useColor ? `\x1b[31m${text}\x1b[0m` : text);

const requiredEnvKeys = [
  "BETTER_AUTH_URL",
  "BETTER_AUTH_SECRET",
  "SPOTIFY_CLIENT_ID",
  "SPOTIFY_CLIENT_SECRET",
  "DATABASE_URL",
];

const requiredTables = ["user", "session", "app_playlist"];

let failures = 0;

function report(ok: boolean, message: string, remediation?: string): void {
  const tag = ok ? green("PASS") : red("FAIL");
  const suffix = ok || !remediation ? "" : `\n      remediation: ${remediation}`;
  console.log(`${tag}  ${message}${suffix}`);
  if (!ok) failures += 1;
}

function errorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = error.code;
    if (typeof code === "string" && code.length > 0) return code;
  }
  return "";
}

const bunVersion = process.versions.bun ?? "";
const [bunMajor = 0, bunMinor = 0] = bunVersion.split(".").map((part) => Number.parseInt(part, 10));
const bunOk = bunVersion !== "" && (bunMajor > 1 || (bunMajor === 1 && bunMinor >= 3));
report(
  bunOk,
  bunOk
    ? `Bun ${bunVersion} (>= 1.3)`
    : `Bun version ${bunVersion || "unknown"} does not meet >= 1.3`,
  "install Bun 1.3 or newer from https://bun.sh/docs/installation, then re-run: bun run doctor",
);

const nodeModulesPath = resolve(root, "node_modules");
report(existsSync(nodeModulesPath), "node_modules directory exists", "run: bun install");

const missingKeys = requiredEnvKeys.filter((key) => !process.env[key]?.trim());
report(
  missingKeys.length === 0,
  missingKeys.length === 0
    ? `required env keys present (${requiredEnvKeys.length}/${requiredEnvKeys.length})`
    : `missing required env keys: ${missingKeys.join(", ")}`,
  "set the missing keys in .env (names only; see .env.example), then re-run: bun run doctor",
);

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: Pool | null = null;
let databaseReady = false;

if (!databaseUrl) {
  report(
    false,
    "Postgres reachable (skipped: DATABASE_URL missing)",
    "set DATABASE_URL in .env, start Postgres with: bun run db:up, then run: bun run db:migrate",
  );
  report(
    false,
    `migrated tables ${requiredTables.join(", ")} present (skipped: DATABASE_URL missing)`,
    "set DATABASE_URL in .env, start Postgres with: bun run db:up, then run: bun run db:migrate",
  );
} else {
  pool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 3000,
    max: 1,
  });
  try {
    try {
      await pool.query("SELECT 1");
      databaseReady = true;
      report(true, "Postgres reachable (SELECT 1)");
    } catch (error) {
      const code = errorCode(error);
      report(
        false,
        `Postgres unreachable${code ? ` (${code})` : ""}`,
        "start Postgres with: bun run db:up; verify DATABASE_URL in .env; then run: bun run db:migrate",
      );
    }

    if (databaseReady) {
      try {
        const result = await pool.query<{ table_name: string }>(
          "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])",
          [requiredTables],
        );
        const present = new Set(result.rows.map((row) => row.table_name));
        const missingTables = requiredTables.filter((table) => !present.has(table));
        report(
          missingTables.length === 0,
          missingTables.length === 0
            ? `migrated tables present: ${requiredTables.join(", ")}`
            : `missing migrated tables: ${missingTables.join(", ")}`,
          "run: bun run db:migrate",
        );
      } catch (error) {
        const code = errorCode(error);
        report(
          false,
          `migrated tables check failed${code ? ` (${code})` : ""}`,
          "run: bun run db:migrate",
        );
      }
    } else {
      report(
        false,
        `migrated tables ${requiredTables.join(", ")} present (skipped: Postgres unreachable)`,
        "fix Postgres connectivity with: bun run db:up, then run: bun run db:migrate",
      );
    }
  } finally {
    await pool.end();
  }
}

let hooksPath = "";
try {
  hooksPath = execFileSync("git", ["config", "--get", "core.hooksPath"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
} catch {
  hooksPath = "";
}
const hooksOk = hooksPath === ".githooks";
report(
  hooksOk,
  hooksOk
    ? "git hooks core.hooksPath = .githooks"
    : `git hooks core.hooksPath is ${hooksPath ? `"${hooksPath}"` : "unset"}`,
  "run: bun run hooks:install",
);

if (failures > 0) {
  console.error(`doctor: ${failures} check(s) failed`);
  process.exit(1);
}
console.log("doctor: all checks passed");
