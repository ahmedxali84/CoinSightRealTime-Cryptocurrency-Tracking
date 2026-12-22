-- Create a price alert
INSERT INTO price_alerts (user_id, coin_id, direction, target_price, created_at)
VALUES (%s, %s, %s, %s, %s)
RETURNING id;
