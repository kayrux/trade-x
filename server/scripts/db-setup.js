// Create the database (if missing) and apply every pending migration in order.
//
//   npm run db:setup                         fresh or already-tracked database
//   npm run db:setup -- --baseline           existing database, all migrations already applied by hand
//   npm run db:setup -- --baseline=006_watchlists
//                                            existing database, applied by hand up to and including 006
//
// Applied files are recorded in schema_migrations, so each file runs exactly once.
// That matters: 008_accounts drops and recreates trades/portfolio_holdings, so it
// must never run twice against a database that holds real trades.
//
// Reads DATABASE_URL from server/.env like the server does.

require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });

const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

const MIGRATIONS_DIR = path.join(__dirname, "..", "migrations");

function parseArgs(argv) {
  const arg = argv.find((a) => a === "--baseline" || a.startsWith("--baseline="));
  if (!arg) return { baseline: null };
  const upTo = arg.includes("=") ? arg.split("=")[1].replace(/\.sql$/, "") : null;
  return { baseline: { upTo } };
}

const quoteIdent = (name) => `"${name.replace(/"/g, '""')}"`;

async function ensureDatabase(connectionString) {
  const url = new URL(connectionString);
  const dbName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!dbName) throw new Error("DATABASE_URL has no database name");

  // Connect to the maintenance database on the same server to create the target.
  url.pathname = "/postgres";
  const admin = new Client({ connectionString: url.toString() });
  await admin.connect();
  try {
    const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (rowCount === 0) {
      await admin.query(`CREATE DATABASE ${quoteIdent(dbName)}`);
      console.log(`created database "${dbName}"`);
    } else {
      console.log(`database "${dbName}" exists`);
    }
  } finally {
    await admin.end();
  }
  return dbName;
}

async function main() {
  const { baseline } = parseArgs(process.argv.slice(2));
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set (server/.env)");

  await ensureDatabase(connectionString);

  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  if (baseline && baseline.upTo && !files.includes(`${baseline.upTo}.sql`)) {
    throw new Error(`--baseline=${baseline.upTo}: no such migration in server/migrations`);
  }

  const db = new Client({ connectionString });
  await db.connect();
  try {
    const { rows: tracked } = await db.query("SELECT to_regclass('public.schema_migrations') AS t");
    const isTracked = tracked[0].t !== null;

    if (!isTracked) {
      const { rows } = await db.query(
        "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'",
      );
      if (rows[0].n > 0 && !baseline) {
        throw new Error(
          "This database already has tables but no schema_migrations record, so there's no way to tell\n" +
            "which migrations it has. Re-running them blindly is unsafe (008 drops trades). Either:\n" +
            "  - npm run db:setup -- --baseline              if every migration is already applied\n" +
            "  - npm run db:setup -- --baseline=<file>       if applied up to and including <file>\n" +
            "  - drop the database and run npm run db:setup  to rebuild it from scratch",
        );
      }
      await db.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          filename   VARCHAR PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`);
    } else if (baseline) {
      throw new Error("--baseline is only for a database with no schema_migrations table yet");
    }

    if (baseline) {
      const upToFile = baseline.upTo ? `${baseline.upTo}.sql` : files[files.length - 1];
      const toMark = files.filter((f) => f <= upToFile);
      for (const f of toMark) {
        await db.query("INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING", [f]);
      }
      console.log(`baseline: marked ${toMark.length} migration(s) as applied, through ${upToFile}`);
    }

    const { rows: done } = await db.query("SELECT filename FROM schema_migrations");
    const applied = new Set(done.map((r) => r.filename));
    const pending = files.filter((f) => !applied.has(f));

    if (pending.length === 0) {
      console.log("schema is up to date");
      return;
    }

    for (const f of pending) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, f), "utf8");
      process.stdout.write(`applying ${f} ... `);
      try {
        await db.query("BEGIN");
        await db.query(sql);
        await db.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [f]);
        await db.query("COMMIT");
        console.log("ok");
      } catch (err) {
        await db.query("ROLLBACK").catch(() => {});
        console.log("FAILED");
        throw new Error(`${f}: ${err.message}`);
      }
    }
    console.log(`applied ${pending.length} migration(s)`);
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
