-- Purchase Order fulfillment, source, and delivery fee tracking on existing orders table.
ALTER TABLE orders ADD COLUMN fulfillment_method TEXT NOT NULL DEFAULT 'pickup';
ALTER TABLE orders ADD COLUMN pickup_location TEXT;
ALTER TABLE orders ADD COLUMN delivery_address TEXT;
ALTER TABLE orders ADD COLUMN delivery_notes TEXT;
ALTER TABLE orders ADD COLUMN delivery_fee_status TEXT NOT NULL DEFAULT 'none';
ALTER TABLE orders ADD COLUMN order_source TEXT NOT NULL DEFAULT 'web';
