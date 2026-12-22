-- Record a purchase
INSERT INTO portfolio_holdings (user_id, coin_id, quantity, buy_price, note, created_at)
VALUES (%s, %s, %s, %s, %s, %s)
RETURNING id;
