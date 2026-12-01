BEGIN;

UPDATE orders
SET admin_data = COALESCE(admin_data, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
  'car inform', COALESCE(
    NULLIF(BTRIM(car_details), ''),
    NULLIF(BTRIM(admin_data->>'car inform'), ''),
    NULLIF(BTRIM(admin_data->>'car detail'), ''),
    NULLIF(BTRIM(admin_data->>'car details'), ''),
    NULLIF(BTRIM(admin_data->>'Car Detail'), ''),
    NULLIF(BTRIM(admin_data->>'Car Details'), ''),
    NULLIF(BTRIM(admin_data->>'Delivery Notes'), '')
  ),
  'Royal Shipment Service Charge', '0',
  'Royal Shipment COD Amount', '0',
  'Royal Shipment Weight', ''
))
WHERE delivery_service = 'Car';

COMMIT;
