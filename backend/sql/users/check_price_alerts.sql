-- After each ETL run: mark every waiting alert whose price target has been crossed
UPDATE price_alerts
SET triggered_at = %s, triggered_price = m.current_price
FROM crypto_market m
WHERE m.coin_id = price_alerts.coin_id
  AND price_alerts.triggered_at IS NULL
  AND m.current_price IS NOT NULL
  AND (
       (price_alerts.direction = 'above' AND m.current_price >= price_alerts.target_price)
    OR (price_alerts.direction = 'below' AND m.current_price <= price_alerts.target_price)
  );
