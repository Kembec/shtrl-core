// Minimal D1 stand-in over bun:sqlite that runs the real migration, so store queries are tested as written.

import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

class Statement {
  constructor(
    private readonly db: Database,
    private readonly sql: string,
    private readonly params: unknown[] = [],
  ) {}

  bind(...params: unknown[]): Statement {
    return new Statement(this.db, this.sql, params);
  }

  async first<T>(): Promise<T | null> {
    return (this.db.query(this.sql).get(...(this.params as never[])) as T) ?? null;
  }

  async run(): Promise<void> {
    this.db.query(this.sql).run(...(this.params as never[]));
  }
}

export function createTestDb(): D1Database {
  const db = new Database(":memory:");
  db.exec(readFileSync(join(import.meta.dir, "..", "migrations", "0001_init.sql"), "utf8"));
  const facade = {
    prepare: (sql: string) => new Statement(db, sql),
    batch: async (statements: Statement[]) => {
      for (const statement of statements) await statement.run();
      return [];
    },
    raw: db,
  };
  return facade as unknown as D1Database;
}

export function rawDb(d1: D1Database): Database {
  return (d1 as unknown as { raw: Database }).raw;
}
