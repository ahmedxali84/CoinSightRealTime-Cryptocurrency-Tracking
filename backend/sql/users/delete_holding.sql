-- Remove a purchase (only the owner's own rows)
DELETE FROM portfolio_holdings WHERE id = %s AND user_id = %s;
