import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";

const globalForDb = globalThis as unknown as {
  __lifeHubPool?: pg.Pool;
  __lifeHubLocal?: Promise<PGlite>;
};

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    globalForDb.__lifeHubPool ??= new pg.Pool({
      connectionString: databaseUrl,
      max: 5,
    });
    return (await globalForDb.__lifeHubPool.query(text, params)).rows as T[];
  }

  globalForDb.__lifeHubLocal ??= startLocal().catch((error: unknown) => {
    globalForDb.__lifeHubLocal = undefined;
    throw error;
  });

  const db = await globalForDb.__lifeHubLocal;
  return (await db.query<T>(text, params)).rows;
}

export type Query = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<T[]>;

/** Runs several statements as one unit: they all apply, or none do. */
export async function sqlTransaction<R>(work: (query: Query) => Promise<R>): Promise<R> {
  if (databaseUrl !== "") {
    globalForDb.__lifeHubPool ??= new pg.Pool({
      connectionString: databaseUrl,
      max: 5,
    });
    const client = await globalForDb.__lifeHubPool.connect();
    try {
      await client.query("begin");
      const result = await work(
        async <T,>(text: string, params: unknown[] = []) =>
          (await client.query(text, params)).rows as T[],
      );
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  globalForDb.__lifeHubLocal ??= startLocal().catch((error: unknown) => {
    globalForDb.__lifeHubLocal = undefined;
    throw error;
  });
  const db = await globalForDb.__lifeHubLocal;
  return db.transaction((tx) =>
    work(async <T,>(text: string, params: unknown[] = []) => (await tx.query<T>(text, params)).rows),
  );
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const migrationsDir = path.join(process.cwd(), "migrations");
  const files = (await readdir(migrationsDir).catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const content = await readFile(path.join(migrationsDir, file), "utf8");
    await db.exec(content);
  }
  return db;
}

export function num(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}
