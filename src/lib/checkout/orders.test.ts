import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, test } from "vitest";
import {
  CHECKOUT_ORDER_STATUSES,
  claimOrder,
  markOrderCreated,
  markOrderUncertain,
  recordSimulatedOrder,
} from "./orders";
import { createPrintifyOrder } from "./printify";
import { checkoutMigrationFiles, createCheckoutTestDatabase } from "./test-database";

const VALID_TIMESTAMP = "2026-11-08T16:21:08.614Z";
const EARLIER_TIMESTAMP = "2026-11-08T16:21:08.500Z";
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function insertRow(
  sqlite: DatabaseSync,
  sessionId: unknown,
  printifyOrderId: unknown,
  status: unknown,
  updatedAt: unknown = VALID_TIMESTAMP,
) {
  return sqlite
    .prepare(
      "INSERT INTO checkout_orders (session_id, printify_order_id, status, updated_at) VALUES (?, ?, ?, ?)",
    )
    .run(
      sessionId as string,
      printifyOrderId as string | null,
      status as string,
      updatedAt as string,
    );
}

describe("checkout_orders database constraints", () => {
  test("migrates existing local and preview rows into a STRICT constrained table", () => {
    const sqlite = new DatabaseSync(":memory:");
    try {
      const [initialMigration, ...subsequentMigrations] = checkoutMigrationFiles;
      sqlite.exec(initialMigration!.sql);
      sqlite
        .prepare(
          "INSERT INTO checkout_orders (session_id, printify_order_id, status, updated_at) VALUES (?, ?, ?, ?)",
        )
        .run(
          "cs_test_b1iyKeCjARd2l4vlfR5OOc8nFf8jTgOs2QKnyVFbnEU3bNwScBOYL46NKq",
          "6ada01be7ae6b31db004588f",
          "created",
          "2026-10-22T12:29:50.568Z",
        );
      sqlite
        .prepare(
          "INSERT INTO checkout_orders (session_id, printify_order_id, status, updated_at) VALUES (?, ?, ?, ?)",
        )
        .run(
          "cs_test_b1HFowr5lo0mF30OFoKZxoJ7OU42flBZz0fSjOrtElMWS0q1n44K0lM7xb",
          null,
          "simulated",
          "2026-11-08T16:21:08.614Z",
        );

      for (const migration of subsequentMigrations) sqlite.exec(migration.sql);

      const tableInfo = sqlite
        .prepare("SELECT strict FROM pragma_table_list WHERE name = 'checkout_orders'")
        .get() as { strict: number };
      expect(tableInfo.strict).toBe(1);

      const rows = sqlite
        .prepare(
          "SELECT session_id, printify_order_id, status, updated_at FROM checkout_orders ORDER BY updated_at",
        )
        .all();
      expect(rows).toEqual([
        {
          session_id: "cs_test_b1iyKeCjARd2l4vlfR5OOc8nFf8jTgOs2QKnyVFbnEU3bNwScBOYL46NKq",
          printify_order_id: "6ada01be7ae6b31db004588f",
          status: "created",
          updated_at: "2026-10-22T12:29:50.568Z",
        },
        {
          session_id: "cs_test_b1HFowr5lo0mF30OFoKZxoJ7OU42flBZz0fSjOrtElMWS0q1n44K0lM7xb",
          printify_order_id: null,
          status: "simulated",
          updated_at: "2026-11-08T16:21:08.614Z",
        },
      ]);
    } finally {
      sqlite.close();
    }
  });

  test("enforces STRICT types, non-null session_id, and Stripe session_id syntax", () => {
    const { sqlite } = createCheckoutTestDatabase();
    try {
      expect(() => insertRow(sqlite, null, null, "pending")).toThrow(/NOT NULL/);
      expect(() => insertRow(sqlite, new Uint8Array([1, 2, 3]), null, "pending")).toThrow(
        /cannot store BLOB/,
      );
      for (const invalidSessionId of ["", "cs_", "pi_123", "cs_test bad", "cs_test-1"]) {
        expect(() => insertRow(sqlite, invalidSessionId, null, "pending")).toThrow(/CHECK/);
      }

      insertRow(sqlite, "cs_once", null, "pending");
      insertRow(sqlite, "cs_test_123", null, "simulated");
      insertRow(sqlite, "cs_live_123", "order_live", "created");
    } finally {
      sqlite.close();
    }
  });

  test("enforces closed status enumeration and valid initial insert states", () => {
    const { sqlite } = createCheckoutTestDatabase();
    try {
      expect(CHECKOUT_ORDER_STATUSES).toEqual([
        "pending",
        "submitting",
        "created",
        "uncertain",
        "simulated",
      ]);
      for (const unknownStatus of ["", "CREATED", "canceled", "failed"]) {
        expect(() => insertRow(sqlite, "cs_bad_status", null, unknownStatus)).toThrow(/CHECK/);
      }
      expect(() => insertRow(sqlite, "cs_init_submitting", null, "submitting")).toThrow(
        /invalid initial status/,
      );
      expect(() => insertRow(sqlite, "cs_init_uncertain", null, "uncertain")).toThrow(
        /invalid initial status/,
      );
    } finally {
      sqlite.close();
    }
  });

  test("enforces status and printify_order_id coupling, Express JSON array shape, and uniqueness", () => {
    const { sqlite } = createCheckoutTestDatabase();
    try {
      // Status 'created' requires a non-empty trimmed scalar or non-empty array of distinct non-empty strings.
      for (const badId of [
        null,
        "",
        "   ",
        " order_1",
        "order_1 ",
        "[]",
        "[invalid",
        '[""]',
        '["  "]',
        "[123]",
        '["order_1","order_1"]',
      ]) {
        expect(() => insertRow(sqlite, "cs_bad_created", badId, "created")).toThrow();
      }

      // Non-created statuses require NULL printify_order_id.
      expect(() => insertRow(sqlite, "cs_pending_with_id", "order_1", "pending")).toThrow(/CHECK/);
      expect(() => insertRow(sqlite, "cs_simulated_with_id", "order_1", "simulated")).toThrow(
        /CHECK/,
      );

      // Valid scalar and Express JSON array IDs are accepted.
      insertRow(sqlite, "cs_live_ordinary", "6ada01be7ae6b31db004588f", "created");
      insertRow(sqlite, "cs_live_express", '["express_1","ordinary_2"]', "created");

      // Duplicate non-null printify_order_id across sessions is rejected, while multiple NULLs are allowed.
      expect(() =>
        insertRow(sqlite, "cs_live_duplicate", "6ada01be7ae6b31db004588f", "created"),
      ).toThrow(/UNIQUE/);
      insertRow(sqlite, "cs_test_sim_1", null, "simulated");
      insertRow(sqlite, "cs_test_sim_2", null, "simulated");
    } finally {
      sqlite.close();
    }
  });

  test("prohibits simulating cs_live_* sessions while allowing cs_test_* created sessions", async () => {
    const { sqlite, db } = createCheckoutTestDatabase();
    try {
      expect(() => insertRow(sqlite, "cs_live_sim", null, "simulated")).toThrow(/CHECK/);
      await expect(recordSimulatedOrder(db, "cs_live_via_helper")).rejects.toThrow(/CHECK/);

      // Counterexample to "created implies cs_live_*": test-shop fulfillment records cs_test_* as created.
      insertRow(sqlite, "cs_test_fulfilled", "test_shop_order", "created");
    } finally {
      sqlite.close();
    }
  });

  test("enforces canonical UTC millisecond updated_at without requiring monotonic wall clocks", () => {
    const { sqlite } = createCheckoutTestDatabase();
    try {
      for (const badTimestamp of [
        "",
        "2026-11-08 16:21:08",
        "2026-11-08T16:21:08Z",
        "2026-11-08T16:21:08.614+01:00",
        "2026-02-30T16:21:08.614Z",
        "2026-13-01T16:21:08.614Z",
        "2026-11-08T25:00:00.000Z",
      ]) {
        expect(() => insertRow(sqlite, "cs_bad_ts", null, "pending", badTimestamp)).toThrow(
          /CHECK/,
        );
      }

      // Counterexample to updated_at monotonicity: cross-isolate clock skew or same-ms updates remain valid.
      insertRow(sqlite, "cs_clock_skew", null, "pending", VALID_TIMESTAMP);
      sqlite
        .prepare(
          "UPDATE checkout_orders SET status = 'submitting', updated_at = ? WHERE session_id = ?",
        )
        .run(VALID_TIMESTAMP, "cs_clock_skew");
      sqlite
        .prepare(
          "UPDATE checkout_orders SET status = 'created', printify_order_id = ?, updated_at = ? WHERE session_id = ?",
        )
        .run("order_clock_skew", EARLIER_TIMESTAMP, "cs_clock_skew");
    } finally {
      sqlite.close();
    }
  });

  test("enforces state transitions, immutability, and append-only ledger semantics", async () => {
    const { sqlite, db } = createCheckoutTestDatabase();
    try {
      // Allowed automated and manual reconciliation lifecycle:
      // pending -> submitting -> uncertain -> pending -> submitting -> created.
      expect(await claimOrder(db, "cs_lifecycle")).toBe("claimed");
      await expect(markOrderUncertain(db, "cs_lifecycle", new Error("timeout"))).rejects.toThrow(
        "manual reconciliation",
      );
      sqlite
        .prepare(
          "UPDATE checkout_orders SET status = 'pending', updated_at = ? WHERE session_id = ?",
        )
        .run(VALID_TIMESTAMP, "cs_lifecycle");
      expect(await claimOrder(db, "cs_lifecycle")).toBe("claimed");
      await markOrderCreated(db, "cs_lifecycle", "order_lifecycle");

      // Terminal 'created' row cannot transition, change order ID, change session_id, or be deleted.
      expect(() =>
        sqlite
          .prepare(
            "UPDATE checkout_orders SET status = 'pending', printify_order_id = NULL WHERE session_id = ?",
          )
          .run("cs_lifecycle"),
      ).toThrow(/terminal status is immutable/);
      expect(() =>
        sqlite
          .prepare(
            "UPDATE checkout_orders SET printify_order_id = 'other_order' WHERE session_id = ?",
          )
          .run("cs_lifecycle"),
      ).toThrow(/terminal status is immutable/);
      expect(() =>
        sqlite
          .prepare("UPDATE checkout_orders SET session_id = 'cs_renamed' WHERE session_id = ?")
          .run("cs_lifecycle"),
      ).toThrow(/session_id is immutable/);
      expect(() =>
        sqlite.prepare("DELETE FROM checkout_orders WHERE session_id = ?").run("cs_lifecycle"),
      ).toThrow(/deletion is prohibited/);

      // Terminal 'simulated' row cannot transition or be deleted.
      await recordSimulatedOrder(db, "cs_test_terminal");
      expect(() =>
        sqlite
          .prepare("UPDATE checkout_orders SET status = 'pending' WHERE session_id = ?")
          .run("cs_test_terminal"),
      ).toThrow(/terminal status is immutable/);
      expect(() =>
        sqlite.prepare("DELETE FROM checkout_orders WHERE session_id = ?").run("cs_test_terminal"),
      ).toThrow(/deletion is prohibited/);

      // Forbidden non-terminal transitions.
      insertRow(sqlite, "cs_pending_only", null, "pending");
      expect(() =>
        sqlite
          .prepare("UPDATE checkout_orders SET status = 'uncertain' WHERE session_id = ?")
          .run("cs_pending_only"),
      ).toThrow(/invalid status transition/);
      expect(() =>
        sqlite
          .prepare("UPDATE checkout_orders SET status = 'simulated' WHERE session_id = ?")
          .run("cs_pending_only"),
      ).toThrow(/invalid status transition/);

      // Uncertain rows cannot jump directly back to submitting without manual reset to pending.
      expect(await claimOrder(db, "cs_uncertain_guard")).toBe("claimed");
      await expect(
        markOrderUncertain(db, "cs_uncertain_guard", new Error("network")),
      ).rejects.toThrow("manual reconciliation");
      expect(() =>
        sqlite
          .prepare("UPDATE checkout_orders SET status = 'submitting' WHERE session_id = ?")
          .run("cs_uncertain_guard"),
      ).toThrow(/invalid status transition/);

      // Manual reconciliation from uncertain directly to created is permitted.
      sqlite
        .prepare(
          "UPDATE checkout_orders SET status = 'created', printify_order_id = 'order_reconciled' WHERE session_id = ?",
        )
        .run("cs_uncertain_guard");

      // Invalid session IDs fail immediately via ON CONFLICT(session_id) DO NOTHING instead of being ignored.
      await expect(claimOrder(db, "invalid_session")).rejects.toThrow(/CHECK/);
    } finally {
      sqlite.close();
    }
  });

  test("rejects blank or duplicate Printify order IDs before writing to the ledger", async () => {
    const address = {
      first_name: "Ada",
      last_name: "Lovelace",
      email: "ada@example.com",
      phone: "+12025550123",
      country: "US",
      region: "CA",
      address1: "10 Main St",
      address2: "",
      city: "Oakland",
      zip: "94612",
    };
    const item = { productId: "5b05842f3921c9547531758d", variantId: 12359, quantity: 1 };

    globalThis.fetch = (async () => Response.json({ id: "   " })) as unknown as typeof fetch;
    await expect(
      createPrintifyOrder(
        { token: "test-token", allowExpress: true },
        "123",
        "cs_test_blank",
        [item],
        address,
        1,
      ),
    ).rejects.toThrow("lacked an order ID");

    globalThis.fetch = (async () =>
      Response.json({ data: [{ type: "order", id: "" }] })) as unknown as typeof fetch;
    await expect(
      createPrintifyOrder(
        { token: "test-token", allowExpress: true },
        "123",
        "cs_test_blank_express",
        [item],
        address,
        3,
      ),
    ).rejects.toThrow("lacked order IDs");

    globalThis.fetch = (async () =>
      Response.json({
        data: [
          { type: "order", id: "same_id" },
          { type: "order", id: "same_id" },
        ],
      })) as unknown as typeof fetch;
    await expect(
      createPrintifyOrder(
        { token: "test-token", allowExpress: true },
        "123",
        "cs_test_dup_express",
        [item],
        address,
        3,
      ),
    ).rejects.toThrow("duplicate order IDs");
  });
});
