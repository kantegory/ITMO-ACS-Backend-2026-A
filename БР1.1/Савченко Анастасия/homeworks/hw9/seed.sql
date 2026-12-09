INSERT INTO cuisines (cuisine_name) VALUES ('итальянская'), ('японская'), ('грузинская');

INSERT INTO restaurants (name, info, city_name, street_address, price_tier, latitude, longitude) VALUES
  ('Trattoria Roma', 'Паста ручной работы и дровяная печь', 'Санкт-Петербург', 'Невский пр., 10', 'mid', 59.9356, 30.3176),
  ('Sakura', 'Роллы и рамен', 'Санкт-Петербург', 'ул. Рубинштейна, 5', 'high', 59.9300, 30.3460),
  ('Хачапури и вино', 'Грузинская кухня', 'Москва', 'Тверская ул., 20', 'low', 55.7650, 37.6050);

INSERT INTO restaurant_cuisines (restaurant_id, cuisine_id) VALUES (1, 1), (2, 2), (3, 3);

INSERT INTO tables (restaurant_id, table_num, capacity, is_available, area) VALUES
  (1, 'A1', 2, true, 'зал'), (1, 'A2', 4, true, 'зал'), (1, 'T1', 6, true, 'терраса'),
  (2, 'B1', 2, true, 'бар'), (3, 'C1', 4, true, 'зал');

INSERT INTO menu_items (restaurant_id, item_name, cost, category_type, in_stock) VALUES
  (1, 'Карбонара', 690, 'main', true), (1, 'Тирамису', 450, 'dessert', true),
  (2, 'Рамен тонкоцу', 790, 'main', true), (3, 'Хачапури по-аджарски', 520, 'main', true);

INSERT INTO restaurant_photos (restaurant_id, photo_url, display_order, alt_text) VALUES
  (1, 'https://storage.yandexcloud.net/photos/roma.jpg', 0, 'Зал Trattoria Roma');
