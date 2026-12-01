BEGIN;

WITH settings AS (
  SELECT COALESCE(
    (SELECT NULLIF(value #>> '{}', '')::numeric
     FROM app_settings WHERE key = 'royalServiceFee' LIMIT 1),
    300
  ) AS shipment_service_fee
), derived AS (
  SELECT o.id,
    GREATEST(1, CEIL(o.total_weight_kg / 5)) * settings.shipment_service_fee AS service_charge
  FROM orders o CROSS JOIN settings
  WHERE o.delivery_service = 'Royal'
)
UPDATE orders o
SET admin_data = COALESCE(o.admin_data, '{}'::jsonb) || jsonb_build_object(
  'Royal Shipment Service Charge', derived.service_charge::text,
  'Royal Shipment COD Amount', GREATEST(0, o.delivery_fee - derived.service_charge)::text,
  'Royal Shipment Weight', o.total_weight_kg::text
)
FROM derived
WHERE o.id = derived.id;

COMMIT;
