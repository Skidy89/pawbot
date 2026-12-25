import { LRUCache } from "lru-cache";
import type { SQLQueryBindings } from "bun:sqlite";
import { db, sanitizeValue } from "./service";
import {
  COLUMNS,
  DEFAULTS,
  type chats,
  type settings,
  type TableMap,
  type TableName,
  type users,
} from "./tables";

type RepositoryOptions = {
  max?: number;
  flushMs?: number;
};

type Patch = Map<string, SQLQueryBindings>;

export class BaseRepository<K extends TableName> {
  private readonly cache: LRUCache<string, Readonly<TableMap[K]>>;
  private readonly pending = new Map<string, Patch>();
  private readonly columns: ReadonlySet<string>;
  private readonly makeDefault: (id: string) => TableMap[K];
  private readonly flushMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly table: K,
    { max = 1000, flushMs = 1000 }: RepositoryOptions = {},
  ) {
    this.columns = COLUMNS[table];
    this.makeDefault = DEFAULTS[table];
    this.flushMs = flushMs;
    this.cache = new LRUCache({ max });
    db.track(this);
  }

  get(id: string): Readonly<TableMap[K]> {
    const cached = this.cache.get(id);
    if (cached) {
      return cached;
    }

    if (this.pending.has(id)) {
      this.flush();
    }

    let row = db
      .getInstance()
      .query<TableMap[K], [string]>(`SELECT * FROM ${this.table} WHERE id = ?`)
      .get(id);

    if (!row) {
      row = this.makeDefault(id);
      this.write(id, this.toPatch(row), true);
    }
    this.cache.set(id, row);
    return row;
  }

  peek(id: string): Readonly<TableMap[K]> | undefined {
    return this.cache.peek(id);
  }

  has(id: string): boolean {
    if (this.cache.has(id) || this.pending.has(id)) {
      return true;
    }
    return (
      db
        .getInstance()
        .query(`SELECT 1 FROM ${this.table} WHERE id = ?`)
        .get(id) !== null
    );
  }

  update(id: string, fields: Partial<Omit<TableMap[K], "id">>): void {
    const patch = this.toPatch(fields);
    if (patch.size === 0) {
      return;
    }

    const current = this.cache.peek(id);
    if (current) {
      this.cache.set(id, applyPatch(current, patch));
    }

    const queued = this.pending.get(id);
    if (queued) {
      for (const [k, v] of patch) {
        queued.set(k, v);
      }
    } else {
      this.pending.set(id, patch);
    }

    if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), this.flushMs);
      this.timer.unref?.();
    }
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pending.size === 0 || !db.isConnected) {
      return;
    }

    const batch = [...this.pending];
    this.pending.clear();
    db.getInstance().transaction(() => {
      for (const [id, patch] of batch) {
        this.write(id, patch);
      }
    })();
  }

  delete(id: string): void {
    this.pending.delete(id);
    this.cache.delete(id);
    db.getInstance().query(`DELETE FROM ${this.table} WHERE id = ?`).run(id);
  }

  /** moves a row to another id, unless that id already has one */
  rename(from: string, to: string): void {
    if (from === to || this.has(to) || !this.has(from)) {
      return;
    }
    this.flush();
    this.cache.delete(from);
    db.getInstance()
      .query(`UPDATE ${this.table} SET id = ? WHERE id = ?`)
      .run(to, from);
  }

  insert(row: TableMap[K]): void {
    const patch = this.toPatch(row);
    this.pending.delete(row.id);
    this.write(row.id, patch);
    this.cache.set(row.id, applyPatch(row, patch));
  }

  insertMany(rows: readonly TableMap[K][]): void {
    if (rows.length === 0) {
      return;
    }
    db.getInstance().transaction(() => {
      for (const row of rows) {
        this.insert(row);
      }
    })();
  }

  count(): number {
    this.flush();
    return (
      db
        .getInstance()
        .query<{ count: number }, []>(
          `SELECT COUNT(*) AS count FROM ${this.table}`,
        )
        .get()?.count ?? 0
    );
  }

  destroy(): void {
    this.flush();
    this.cache.clear();
  }

  private toPatch(fields: object): Patch {
    const patch: Patch = new Map();
    for (const [k, v] of Object.entries(fields)) {
      if (k !== "id" && this.columns.has(k)) {
        patch.set(k, sanitizeValue(v));
      }
    }
    return patch;
  }

  private write(id: string, patch: Patch, ignoreExisting = false): void {
    const names = ["id"];
    const values: SQLQueryBindings[] = [id];
    const sets: string[] = [];
    for (const [k, v] of patch) {
      names.push(k);
      values.push(v);
      sets.push(`${k} = excluded.${k}`);
    }
    const action =
      ignoreExisting || sets.length === 0
        ? "NOTHING"
        : `UPDATE SET ${sets.join(", ")}`;

    db.getInstance()
      .query(
        `INSERT INTO ${this.table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")}) ON CONFLICT(id) DO ${action}`,
      )
      .run(...values);
  }
}

function applyPatch<T extends object>(row: T, patch: Patch): T {
  const next = structuredClone(row);
  for (const [k, v] of patch) {
    if (Object.hasOwn(next, k)) {
      Reflect.set(next, k, v);
    }
  }
  return next;
}

export const getUsers = new BaseRepository("users");
export const getChats = new BaseRepository("chats");
export const getSettings = new BaseRepository("settings");

export function FromDatabase({
  jid,
  pn,
  chat,
  chatJid,
  socketJid,
}: {
  jid: string;
  pn: string | undefined;
  chat: string;
  chatJid: string;
  socketJid: string;
}): { users: users; chats: chats; settings: settings } {
  // rows created before the LID was known are stored under the phone number
  if (pn) {
    getUsers.rename(pn, jid);
  }
  getChats.rename(chatJid, chat);
  if (pn && getUsers.get(jid).pn !== pn) {
    getUsers.update(jid, { pn });
  }
  const users = getUsers.get(jid);
  const chats = getChats.get(chat);
  const settings = getSettings.get(socketJid);
  return { users, chats, settings };
}
