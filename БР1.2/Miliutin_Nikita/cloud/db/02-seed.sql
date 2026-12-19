BEGIN;

INSERT INTO restaurants (name, description, address, city, price_category, cuisines) VALUES
    ('Bella Pasta', 'Итальянская кухня и домашняя паста', 'ул. Ленина, 10', 'Санкт-Петербург', 'medium', ARRAY['Итальянская']),
    ('Sakura', 'Японская кухня, суши и рамен', 'Невский проспект, 25', 'Санкт-Петербург', 'high', ARRAY['Японская']);

INSERT INTO restaurant_tables (restaurant_id, table_number, capacity, location_description) VALUES
    (1, 1, 2, 'у окна'),
    (1, 2, 4, 'в центре зала'),
    (2, 1, 4, 'у барной стойки');

COMMIT;
