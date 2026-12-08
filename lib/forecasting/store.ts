import "server-only";

import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { Pool } from "pg";
import { emptyState } from "./model";
import type { ForecastState } from "./model";

type Sqlite = {
  exec(sql: string): void;
  prepare(sql: string): { get(): { document: string }; run(document: string): void };
};

const sqliteSchema = "CREATE TABLE IF NOT EXISTS forecasting_state (id integer PRIMARY KEY, document text NOT NULL)";
let pool: Pool | undefined;
let database: Sqlite | undefined;
let initialized: Promise<void> | undefined;

export class ForecastError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function localDatabase() {
  if (!database) {
    const directory = resolve(/* turbopackIgnore: true */ process.env.ARCADIA_DATA_DIR || ".arcadia-data");
    mkdirSync(directory, { recursive: true });
    database = new DatabaseSync(resolve(/* turbopackIgnore: true */ directory, "forecasting.db"));
    database.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; ${sqliteSchema}`);
    database.prepare("INSERT OR IGNORE INTO forecasting_state VALUES (1, ?)").run(JSON.stringify(emptyState()));
  }
  return database;
}

function parseState(document: string) {
  return { ...emptyState(), ...JSON.parse(document) } as ForecastState;
}

async function transactBlob<T>(token: string, action: (state: ForecastState) => T, mutate: boolean): Promise<T> {
  const name = process.env.VERCEL_ENV === "preview" ? "forecasting/preview.json" : "forecasting/production.json";
  for (let attempt = 0; attempt < 6; attempt++) {
    // Compression makes the Blob CDN return a weak ETag, which If-Match rejects.
    const document = await get(name, {
      token, access: "private", useCache: false,
      ...(mutate ? { headers: { "Accept-Encoding": "identity" } } : {}),
    });
    const state = document?.statusCode === 200 ? parseState(await new Response(document.stream).text()) : emptyState();
    const before = mutate ? JSON.stringify(state) : "";
    const result = action(state);
    if (!mutate) return result;
    const after = JSON.stringify(state);
    if (after === before) return result;
    try {
      await put(name, after, {
        token, access: "private", contentType: "application/json",
        addRandomSuffix: false, allowOverwrite: Boolean(document), ifMatch: document?.blob.etag,
      });
      return result;
    } catch (error) {
      const conflict = error instanceof BlobPreconditionFailedError || (!document && error instanceof Error && /already exists/i.test(error.message));
      if (!conflict) throw error;
      await new Promise((resolve) => setTimeout(resolve, 30 + attempt * 35));
    }
  }
  throw new ForecastError("Arcadia is busy. Retry the request.", 503);
}

export async function transact<T>(action: (state: ForecastState) => T, mutate = true): Promise<T> {
  const connectionString = process.env.ARCADIA_DATABASE_URL;
  const blobToken = process.env.ARCADIA_BLOB_TOKEN || process.env.BLOB_READ_WRITE_TOKEN;
  if (!connectionString && blobToken) return transactBlob(blobToken, action, mutate);
  if (!connectionString) {
    if (process.env.VERCEL === "1") throw new ForecastError("Forecasting data store is unavailable.", 503);
    const db = localDatabase();
    if (mutate) db.exec("BEGIN IMMEDIATE");
    try {
      const state = parseState(db.prepare("SELECT document FROM forecasting_state WHERE id = 1").get().document);
      const result = action(state);
      if (mutate) {
        db.prepare("UPDATE forecasting_state SET document = ? WHERE id = 1").run(JSON.stringify(state));
        db.exec("COMMIT");
      }
      return result;
    } catch (error) {
      if (mutate) db.exec("ROLLBACK");
      throw error;
    }
  }

  pool ??= new Pool({ connectionString, max: 4, connectionTimeoutMillis: 5000 });
  initialized ??= pool.query(sqliteSchema).then(async () => {
    await pool!.query("INSERT INTO forecasting_state VALUES (1, $1) ON CONFLICT DO NOTHING", [JSON.stringify(emptyState())]);
  }).catch((error) => {
    initialized = undefined;
    throw error;
  });
  await initialized;
  const client = await pool.connect();
  try {
    if (mutate) await client.query("BEGIN");
    const { rows } = await client.query<{ document: string }>(`SELECT document FROM forecasting_state WHERE id = 1${mutate ? " FOR UPDATE" : ""}`);
    const state = parseState(rows[0].document);
    const result = action(state);
    if (mutate) {
      await client.query("UPDATE forecasting_state SET document = $1 WHERE id = 1", [JSON.stringify(state)]);
      await client.query("COMMIT");
    }
    return result;
  } catch (error) {
    if (mutate) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
