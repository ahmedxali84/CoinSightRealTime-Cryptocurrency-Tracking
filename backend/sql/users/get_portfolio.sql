-- A user's holdings with the latest price (portfolio_holdings <-> crypto_market)
SELECT
    h.id, h.coin_id, m.symbol, m.name, m.image, h.quantity, h.buy_price,
    m.current_price, m.price_change_24h, h.note, h.created_at
FROM portfolio_holdings h
JOIN crypto_market m ON m.coin_id = h.coin_id
WHERE h.user_id = %s
ORDER BY h.created_at DESC;
