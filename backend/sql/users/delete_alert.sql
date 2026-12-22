-- Remove an alert (only the owner's own rows)
DELETE FROM price_alerts WHERE id = %s AND user_id = %s;
