import { mkdir } from "node:fs/promises";
import { Database, type SQLQueryBindings } from "bun:sqlite";
import path from "node:path";
import { TABLES, indexes } from "./tables";

export function sanitizeValue(v: unknown): SQLQueryBindings {
  switch (typeof v) {
    case "number":
      return Number.isFinite(v)
        ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(v)))
        : 0;
    case "boolean":
      return v ? 1 : 0;
    case "undefined":
      return null;
    case "object":
      if (v === null || v instanceof Uint8Array) {
        return v;
      }
      return JSON.stringify(v);
    case "string":
      return v;
    case "symbol":
      return String(v);
    case "bigint":
      return Number(v);
    case "function":
      return String(v);
    default:
      return v as SQLQueryBindings;
  }
}

export function sanitizeObject<T extends object>(obj: T): T {
  const entries = Object.entries(obj);
  for (const entry of entries) {
    entry[1] = sanitizeValue(entry[1]);
  }
  return Object.fromEntries(entries) as T;
}

type Flushable = { flush(): void };

export class DatabaseService {
  private db: Database | null = null;
  private readonly flushables = new Set<Flushable>();

  constructor(
    private readonly dir: string,
    private readonly datafile = "pawbase.db",
  ) {}

  async connect(): Promise<void> {
    if (this.db) {
      return;
    }
    const dir = path.join(process.cwd(), this.dir);
    await mkdir(dir, { recursive: true });

    const db = new Database(path.join(dir, this.datafile), {
      create: true,
      strict: true,
    });
    db.run("PRAGMA journal_mode = WAL");
    db.run("PRAGMA synchronous = NORMAL");
    db.run("PRAGMA journal_size_limit = 6144000");
    db.run("PRAGMA foreign_keys = ON");
    db.run("PRAGMA temp_store = MEMORY");

    db.transaction(() => {
      for (const sql of Object.values(TABLES)) {
        db.run(sql);
      }
      for (const sql of indexes) {
        db.run(sql);
      }
    })();

    this.db = db;
  }

  get isConnected(): boolean {
    return this.db !== null;
  }

  track(f: Flushable): void {
    this.flushables.add(f);
  }

  disconnect(): void {
    if (!this.db) {
      return;
    }
    for (const f of this.flushables) {
      f.flush();
    }
    this.db.run("PRAGMA optimize");
    this.db.close();
    this.db = null;
  }

  getInstance(): Database {
    if (!this.db) {
      throw new Error("Database is not connected.");
    }
    return this.db;
  }
}

export const db = new DatabaseService("sqlite");
