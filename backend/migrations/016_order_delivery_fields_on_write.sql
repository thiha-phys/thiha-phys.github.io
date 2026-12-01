BEGIN;

CREATE OR REPLACE FUNCTION set_order_delivery_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  configured_fee numeric;
  car_info text;
  service_charge integer;
  cod_amount integer;
BEGIN
  SELECT CASE
    WHEN NULLIF(value #>> '{}', '') ~ '^[0-9]+(\.[0-9]+)?$'
      THEN (value #>> '{}')::numeric
    ELSE 300
  END
  INTO configured_fee
  FROM app_settings
  WHERE key = 'royalServiceFee'
  LIMIT 1;

  configured_fee := COALESCE(configured_fee, 300);

  car_info := COALESCE(
    NULLIF(BTRIM(NEW.car_details), ''),
    NULLIF(BTRIM(NEW.admin_data->>'car inform'), ''),
    NULLIF(BTRIM(NEW.admin_data->>'car detail'), ''),
    NULLIF(BTRIM(NEW.admin_data->>'car details'), ''),
    NULLIF(BTRIM(NEW.admin_data->>'Car Detail'), ''),
    NULLIF(BTRIM(NEW.admin_data->>'Car Details'), ''),
    NULLIF(BTRIM(NEW.admin_data->>'Delivery Notes'), ''),
    ''
  );

  IF NEW.delivery_service = 'Royal' THEN
    service_charge := GREATEST(1, CEIL(COALESCE(NEW.total_weight_kg, 0) / 5))::integer
      * configured_fee::integer;
    cod_amount := GREATEST(0, COALESCE(NEW.delivery_fee, 0) - service_charge);
  ELSE
    service_charge := 0;
    cod_amount := 0;
  END IF;

  IF NEW.delivery_service = 'Car' THEN
    NEW.car_details := car_info;
  END IF;

  NEW.shipment_service_charge := service_charge;
  NEW.shipment_cod_amount := cod_amount;
  NEW.admin_data := COALESCE(NEW.admin_data, '{}'::jsonb) || jsonb_build_object(
    'car inform', car_info,
    'Royal Shipment Service Charge', service_charge::text,
    'Royal Shipment COD Amount', cod_amount::text,
    'Royal Shipment Weight', CASE
      WHEN NEW.delivery_service = 'Royal' THEN COALESCE(NULLIF(BTRIM(NEW.admin_data->>'Royal Shipment Weight'), ''), '')
      ELSE ''
    END
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_delivery_fields_on_write ON orders;
CREATE TRIGGER orders_delivery_fields_on_write
BEFORE INSERT OR UPDATE OF delivery_service, car_details, delivery_fee,
  total_weight_kg, shipment_service_charge, shipment_cod_amount, admin_data
ON orders
FOR EACH ROW
EXECUTE FUNCTION set_order_delivery_fields();

COMMIT;
