-- PR 7: merch is in stock or out of stock per variant (colour + size), no counts needed.
-- Stock counts, online orders and the orders/sales menu are switches in Studio › Settings, all off by default (kv set:*).
ALTER TABLE variants ADD COLUMN in_stock INTEGER NOT NULL DEFAULT 1;
