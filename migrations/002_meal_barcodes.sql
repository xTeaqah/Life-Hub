alter table meal_logs add column if not exists barcode text;
alter table meal_logs add column if not exists grams numeric(7, 1);
