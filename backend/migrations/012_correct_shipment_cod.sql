BEGIN;

WITH settings AS (
  SELECT COALESCE(
    (SELECT NULLIF(value #>> '{}', '')::numeric
     FROM app_settings WHERE key = 'royalServiceFee' LIMIT 1),
    300
  ) AS royal_service_fee
), derived AS (
  SELECT o.id,
    CASE WHEN o.delivery_service = 'Royal'
      THEN GREATEST(1, CEIL(o.total_weight_kg / 5)) * settings.royal_service_fee
      ELSE 0
    END AS shipment_service_charge
  FROM orders o CROSS JOIN settings
)
UPDATE orders o
SET admin_data = COALESCE(o.admin_data, '{}'::jsonb) || jsonb_build_object(
  'Royal Shipment Service Charge', derived.shipment_service_charge::text,
  'Royal Shipment COD Amount', CASE WHEN o.delivery_service = 'Royal'
    THEN GREATEST(0, o.subtotal + o.delivery_fee - derived.shipment_service_charge)::text
    ELSE '0'
  END
)
FROM derived
WHERE o.id = derived.id;

COMMIT;
