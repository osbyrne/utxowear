import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { CheckoutDatabase } from "./orders";

const migrationsDirectory = new URL("../../../migrations/", import.meta.url);

export const checkoutMigrationFiles = readdirSync(migrationsDirectory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => ({
    name,
    sql: readFileSync(new URL(name, migrationsDirectory), "utf8"),
  }));

/** An in-memory SQLite database with every checkout migration applied, exposed as a D1-shaped binding. */
export function createCheckoutTestDatabase(): { sqlite: DatabaseSync; db: CheckoutDatabase } {
  const sqlite = new DatabaseSync(":memory:");
  for (const migration of checkoutMigrationFiles) sqlite.exec(migration.sql);
  const db: CheckoutDatabase = {
    prepare(query) {
      return {
        bind(...values) {
          return {
            async run() {
              return { meta: { changes: Number(sqlite.prepare(query).run(...values).changes) } };
            },
            async first<T>() {
              return (sqlite.prepare(query).get(...values) ?? null) as T | null;
            },
          };
        },
      };
    },
  };
  return { sqlite, db };
}
