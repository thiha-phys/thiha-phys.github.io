BEGIN;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS shipment_service_charge integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS shipment_cod_amount integer NOT NULL DEFAULT 0;

WITH settings AS (
  SELECT COALESCE(
    (SELECT NULLIF(value #>> '{}', '')::numeric
     FROM app_settings WHERE key = 'royalServiceFee' LIMIT 1),
    300
  ) AS shipment_service_fee
), derived AS (
  SELECT o.id,
    CASE WHEN o.delivery_service = 'Royal'
      THEN GREATEST(1, CEIL(o.total_weight_kg / 5)) * settings.shipment_service_fee
      ELSE 0
    END AS service_charge
  FROM orders o CROSS JOIN settings
)
UPDATE orders o
SET shipment_service_charge = derived.service_charge::integer,
    shipment_cod_amount = CASE WHEN o.delivery_service = 'Royal'
      THEN GREATEST(0, o.delivery_fee - derived.service_charge)::integer
      ELSE 0
    END,
    admin_data = COALESCE(o.admin_data, '{}'::jsonb) || jsonb_build_object(
      'car inform', COALESCE(NULLIF(BTRIM(o.car_details), ''), NULLIF(BTRIM(o.admin_data->>'car inform'), ''), ''),
      'Royal Shipment Service Charge', CASE WHEN o.delivery_service = 'Royal' THEN derived.service_charge::text ELSE '0' END,
      'Royal Shipment COD Amount', CASE WHEN o.delivery_service = 'Royal'
        THEN GREATEST(0, o.delivery_fee - derived.service_charge)::text ELSE '0' END,
      'Royal Shipment Weight', CASE WHEN o.delivery_service = 'Royal' THEN o.total_weight_kg::text ELSE '' END
    )
FROM derived
WHERE o.id = derived.id;

COMMIT;
