ALTER TABLE room_service_requests ADD COLUMN IF NOT EXISTS folio_posted BOOLEAN NOT NULL DEFAULT FALSE;

-- Prior releases showed the lines in the guest UI without posting them to the room.
WITH posted AS (
    UPDATE room_service_requests AS request
       SET folio_posted = TRUE
      FROM rooms AS room
     WHERE room.hotel_id = request.hotel_id
       AND room.room_service_stay_id = request.billing_stay_id
       AND room.occupied AND NOT request.folio_posted
       AND request.charge_minor > 0 AND request.status <> 'CANCELLED'
       AND COALESCE(room.folio_balance, '') !~* 'settled|house account'
    RETURNING room.id AS room_id, request.charge_minor
), totals AS (
    SELECT room_id, SUM(charge_minor) / 100.0 AS amount
      FROM posted GROUP BY room_id
)
UPDATE rooms AS room
   SET folio_balance = '₹' || ROUND(COALESCE(NULLIF(REGEXP_REPLACE(room.folio_balance, '[^0-9.]', '', 'g'), '')::numeric, 0) + totals.amount, 2)
  FROM totals WHERE room.id = totals.room_id;
