-- Stock on hand per item, batch and location: the sum of movements into it minus movements out of it.
-- A plain view (not materialised) so it is always current; add an index-backed table later if it gets slow.
CREATE VIEW "stock_levels" AS
SELECT item_type, item_id, batch_id, location_id, SUM(qty)::integer AS qty
FROM (
  SELECT item_type, item_id, batch_id, to_location_id AS location_id, qty FROM stock_movements WHERE to_location_id IS NOT NULL
  UNION ALL
  SELECT item_type, item_id, batch_id, from_location_id AS location_id, -qty FROM stock_movements WHERE from_location_id IS NOT NULL
) m
GROUP BY item_type, item_id, batch_id, location_id;
