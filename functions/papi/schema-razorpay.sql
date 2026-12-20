-- Run ONCE in Cloudflare -> Workers & Pages -> D1 -> your PDB database -> Console.
-- Run the two lines one after the other.
ALTER TABLE orders ADD COLUMN rzp_order_id TEXT;
CREATE INDEX IF NOT EXISTS idx_orders_rzp ON orders(rzp_order_id);
