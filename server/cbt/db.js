import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config();

const { Pool, Client } = pg;

function safeDecode(val) {
  if (!val || !/%[0-9A-Fa-f]{2}/.test(val)) return val;
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

// Parse postgres:// / postgresql:// robustly even if the password contains
// unescaped URL characters like #, @, $, &, or ! (common in Render env pastes).
export function parseDatabaseUrl(rawUrl, overrideDatabase = null) {
  const trimmed = String(rawUrl || "").trim();
  const match = trimmed.match(/^postgres(?:ql)?:\/\/(.*)$/i);
  if (!match) throw new Error("Invalid PostgreSQL DATABASE_URL scheme");

  const body = match[1];
  const lastAt = body.lastIndexOf("@");
  if (lastAt === -1) throw new Error("DATABASE_URL missing '@' host separator");

  const userInfo = body.slice(0, lastAt);
  const hostAndRest = body.slice(lastAt + 1);
  const firstColon = userInfo.indexOf(":");
  if (firstColon === -1) throw new Error("DATABASE_URL missing ':' password separator");

  const user = safeDecode(userInfo.slice(0, firstColon));
  const password = safeDecode(userInfo.slice(firstColon + 1));

  const qIdx = hostAndRest.indexOf("?");
  const hostPath = qIdx >= 0 ? hostAndRest.slice(0, qIdx) : hostAndRest;
  const slashIdx = hostPath.indexOf("/");
  const hostPort = slashIdx >= 0 ? hostPath.slice(0, slashIdx) : hostPath;
  const dbFromUrl = slashIdx >= 0 ? hostPath.slice(slashIdx + 1) : "postgres";

  let host = hostPort;
  let port = 5432;
  if (hostPort.startsWith("[")) {
    const endBracket = hostPort.indexOf("]");
    host = hostPort.slice(1, endBracket);
    const portPart = hostPort.slice(endBracket + 2);
    if (portPart) port = Number(portPart) || 5432;
  } else {
    const portColon = hostPort.lastIndexOf(":");
    if (portColon > -1) {
      host = hostPort.slice(0, portColon);
      port = Number(hostPort.slice(portColon + 1)) || 5432;
    }
  }

  const database = overrideDatabase || safeDecode(dbFromUrl) || "postgres";
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(host.toLowerCase());

  return {
    host,
    port,
    user,
    password,
    database,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  };
}

function buildPgConfig(overrideDatabase = null) {
  if (process.env.DATABASE_URL) {
    return parseDatabaseUrl(process.env.DATABASE_URL, overrideDatabase);
  }
  return {
    host: process.env.PGHOST || "localhost",
    port: Number(process.env.PGPORT || 5432),
    database: overrideDatabase || process.env.PGDATABASE || "campus_point_cbt",
    user: process.env.PGUSER || "postgres",
    password: process.env.PGPASSWORD || "postgres",
    ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : false,
  };
}

function targetDatabaseName() {
  if (process.env.DATABASE_URL) {
    try {
      return parseDatabaseUrl(process.env.DATABASE_URL).database;
    } catch {}
  }
  return process.env.PGDATABASE || "campus_point_cbt";
}

function formatPgError(err) {
  if (!err) return "Unknown PostgreSQL error";
  if (err.message) return err.message;
  if (Array.isArray(err.errors) && err.errors.length > 0) {
    return err.errors.map((e) => e?.message || e?.code || String(e)).filter(Boolean).join("; ");
  }
  return err.code || String(err);
}

let pool = null;
const dbState = {
  ready: false,
  database: targetDatabaseName(),
  lastError: null,
  lastCheckedAt: null,
};

export function getPool() {
  if (!pool) {
    pool = new Pool({
      ...buildPgConfig(),
      max: Number(process.env.PG_POOL_MAX || 15),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 8000,
    });
    pool.on("error", (err) => {
      const msg = formatPgError(err);
      console.error("⚠️ Unexpected idle CBT PostgreSQL error:", msg);
      dbState.ready = false;
      dbState.lastError = msg;
    });
  }
  return pool;
}

export async function query(text, params = []) {
  return getPool().query(text, params);
}

export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function createDatabaseIfMissing() {
  const dbName = targetDatabaseName();
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(`Invalid database name "${dbName}" — use alphanumeric/underscore only.`);
  }
  const adminClient = new Client(buildPgConfig("postgres"));
  await adminClient.connect();
  try {
    const exists = await adminClient.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (exists.rows.length === 0) {
      await adminClient.query(`CREATE DATABASE "${dbName}"`);
      console.log(`✅ Created PostgreSQL database "${dbName}"`);
    }
  } finally {
    await adminClient.end();
  }
}

export async function ensureCbtDatabase() {
  dbState.database = targetDatabaseName();
  try {
    try {
      await query("SELECT 1");
    } catch (err) {
      if (err?.code === "3D000") {
        await createDatabaseIfMissing();
        if (pool) {
          await pool.end().catch(() => {});
          pool = null;
        }
        await query("SELECT 1");
      } else {
        throw err;
      }
    }

    const schemaSql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
    await query(schemaSql);

    dbState.ready = true;
    dbState.lastError = null;
    dbState.lastCheckedAt = new Date().toISOString();
    console.log(`✅ CBT PostgreSQL ready (db: ${dbState.database})`);
    return true;
  } catch (err) {
    const msg = formatPgError(err);
    dbState.ready = false;
    dbState.lastError = msg;
    dbState.lastCheckedAt = new Date().toISOString();
    console.warn("⚠️ CBT PostgreSQL unavailable:", msg);
    return false;
  }
}

export function getCbtDbStatus() {
  return { ...dbState };
}

export async function closeCbtPool() {
  if (pool) {
    await pool.end().catch(() => {});
    pool = null;
  }
}
