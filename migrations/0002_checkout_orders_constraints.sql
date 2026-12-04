CREATE TABLE checkout_orders_constrained (
  session_id TEXT PRIMARY KEY NOT NULL CHECK (
    session_id GLOB 'cs_?*'
    AND session_id NOT GLOB '*[^A-Za-z0-9_]*'
  ),
  printify_order_id TEXT,
  status TEXT NOT NULL CHECK (
    status IN ('pending', 'submitting', 'created', 'uncertain', 'simulated')
  ),
  updated_at TEXT NOT NULL CHECK (
    length(updated_at) = 24
    AND strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) IS updated_at
  ),
  CHECK (
    (
      status = 'created'
      AND printify_order_id IS NOT NULL
      AND length(printify_order_id) > 0
      AND printify_order_id = trim(printify_order_id)
      AND (
        printify_order_id NOT GLOB '[[]*'
        OR (
          json_valid(printify_order_id)
          AND json_type(printify_order_id) = 'array'
          AND json_array_length(printify_order_id) > 0
        )
      )
    )
    OR (
      status <> 'created'
      AND printify_order_id IS NULL
    )
  ),
  CHECK (NOT (status = 'simulated' AND session_id GLOB 'cs_live_*'))
) STRICT;

INSERT INTO checkout_orders_constrained (session_id, printify_order_id, status, updated_at)
SELECT session_id, printify_order_id, status, updated_at
FROM checkout_orders;

DROP TABLE checkout_orders;

ALTER TABLE checkout_orders_constrained RENAME TO checkout_orders;

CREATE UNIQUE INDEX checkout_orders_printify_order_id_unique
  ON checkout_orders (printify_order_id)
  WHERE printify_order_id IS NOT NULL;

CREATE TRIGGER checkout_orders_validate_insert
BEFORE INSERT ON checkout_orders
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN NEW.status IN ('submitting', 'uncertain')
      THEN RAISE(ABORT, 'checkout_orders: invalid initial status')
    WHEN NEW.printify_order_id IS NOT NULL
      AND NEW.printify_order_id GLOB '[[]*'
      AND json_valid(NEW.printify_order_id)
      AND json_type(NEW.printify_order_id) = 'array'
      AND (
        EXISTS (
          SELECT 1
          FROM json_each(NEW.printify_order_id)
          WHERE type <> 'text' OR length(value) = 0 OR value <> trim(value)
        )
        OR (
          SELECT COUNT(*) <> COUNT(DISTINCT value)
          FROM json_each(NEW.printify_order_id)
        )
      )
      THEN RAISE(ABORT, 'checkout_orders: invalid printify_order_id array')
  END;
END;

CREATE TRIGGER checkout_orders_validate_update
BEFORE UPDATE ON checkout_orders
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN NEW.session_id <> OLD.session_id
      THEN RAISE(ABORT, 'checkout_orders: session_id is immutable')
    WHEN OLD.status IN ('created', 'simulated')
      THEN RAISE(ABORT, 'checkout_orders: terminal status is immutable')
    WHEN NEW.status IN ('pending', 'submitting', 'created', 'uncertain', 'simulated')
      AND NOT (
        (OLD.status = 'pending' AND NEW.status IN ('submitting', 'created'))
        OR (OLD.status = 'submitting' AND NEW.status IN ('created', 'uncertain', 'pending'))
        OR (OLD.status = 'uncertain' AND NEW.status IN ('created', 'pending'))
      )
      THEN RAISE(ABORT, 'checkout_orders: invalid status transition')
    WHEN NEW.printify_order_id IS NOT NULL
      AND NEW.printify_order_id GLOB '[[]*'
      AND json_valid(NEW.printify_order_id)
      AND json_type(NEW.printify_order_id) = 'array'
      AND (
        EXISTS (
          SELECT 1
          FROM json_each(NEW.printify_order_id)
          WHERE type <> 'text' OR length(value) = 0 OR value <> trim(value)
        )
        OR (
          SELECT COUNT(*) <> COUNT(DISTINCT value)
          FROM json_each(NEW.printify_order_id)
        )
      )
      THEN RAISE(ABORT, 'checkout_orders: invalid printify_order_id array')
  END;
END;

CREATE TRIGGER checkout_orders_prevent_delete
BEFORE DELETE ON checkout_orders
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'checkout_orders: deletion is prohibited');
END;
