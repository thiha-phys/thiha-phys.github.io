BEGIN;

-- The current trigger declares shipment_cod_amount in its UPDATE OF list,
-- so remove it before dropping the column it depends on.
DROP TRIGGER IF EXISTS orders_delivery_fields_on_write ON orders;

ALTER TABLE orders
  ALTER COLUMN shipment_service_charge DROP NOT NULL,
  ALTER COLUMN shipment_service_charge DROP DEFAULT;

ALTER TABLE orders DROP COLUMN IF EXISTS shipment_cod_amount;

CREATE OR REPLACE FUNCTION set_order_delivery_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  car_info text;
  shipment_service_charge_text text;
  royal_shipment_weight text;
BEGIN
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
    shipment_service_charge_text := NULLIF(BTRIM(NEW.admin_data->>'Royal Shipment Service Charge'), '');
    royal_shipment_weight := COALESCE(NULLIF(BTRIM(NEW.admin_data->>'Royal Shipment Weight'), ''), '');
  ELSE
    shipment_service_charge_text := NULL;
    royal_shipment_weight := '';
  END IF;

  IF NEW.delivery_service = 'Car' THEN
    NEW.car_details := car_info;
  END IF;

  NEW.shipment_service_charge := CASE
    WHEN shipment_service_charge_text ~ '^[0-9]+$' THEN shipment_service_charge_text::integer
    ELSE NULL
  END;
  NEW.admin_data := (COALESCE(NEW.admin_data, '{}'::jsonb)
    - 'Royal Shipment COD Amount'
    - 'Confirm Service COD')
    || jsonb_build_object(
      'car inform', car_info,
      'Royal Shipment Service Charge', COALESCE(shipment_service_charge_text, ''),
      'Royal Shipment Weight', royal_shipment_weight
    );

  RETURN NEW;
END;
$$;

CREATE TRIGGER orders_delivery_fields_on_write
BEFORE INSERT OR UPDATE OF delivery_service, car_details, delivery_fee,
  total_weight_kg, shipment_service_charge, admin_data
ON orders
FOR EACH ROW
EXECUTE FUNCTION set_order_delivery_fields();

UPDATE orders
SET shipment_service_charge = NULL,
    admin_data = (COALESCE(admin_data, '{}'::jsonb)
      - 'Royal Shipment Service Charge'
      - 'Royal Shipment COD Amount'
      - 'Confirm Service COD'),
    royal_data = COALESCE(royal_data, '{}'::jsonb)
      - 'serviceCharge'
      - 'cod',
    updated_at = now();

COMMIT;
