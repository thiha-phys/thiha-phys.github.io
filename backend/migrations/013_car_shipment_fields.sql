BEGIN;

WITH settings AS (
  SELECT COALESCE(
    (SELECT NULLIF(value #>> '{}', '')::numeric
     FROM app_settings WHERE key = 'royalServiceFee' LIMIT 1),
    300
  ) AS shipment_service_fee
), derived AS (
  SELECT o.id,
    CASE WHEN o.delivery_service IN ('Royal', 'Car')
      THEN GREATEST(1, CEIL(o.total_weight_kg / 5)) * settings.shipment_service_fee
      ELSE 0
    END AS service_charge,
    COALESCE(
      NULLIF(BTRIM(o.car_details), ''),
      NULLIF(BTRIM(o.admin_data->>'car inform'), ''),
      NULLIF(BTRIM(o.admin_data->>'car detail'), ''),
      NULLIF(BTRIM(o.admin_data->>'car details'), ''),
      NULLIF(BTRIM(o.admin_data->>'Car Detail'), ''),
      NULLIF(BTRIM(o.admin_data->>'Car Details'), ''),
      CASE WHEN o.delivery_service = 'Car'
        THEN NULLIF(BTRIM(o.admin_data->>'Delivery Notes'), '')
      END
    ) AS car_info
  FROM orders o CROSS JOIN settings
)
UPDATE orders o
SET admin_data = COALESCE(o.admin_data, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
  'car inform', derived.car_info,
  'Royal Shipment Service Charge', derived.service_charge::text,
  'Royal Shipment COD Amount',
    GREATEST(0, o.subtotal + o.delivery_fee - derived.service_charge)::text,
  'Royal Shipment Weight', o.total_weight_kg::text
))
FROM derived
WHERE o.id = derived.id;

COMMIT;
