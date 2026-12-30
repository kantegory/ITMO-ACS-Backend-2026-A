BEGIN;
WITH c AS (INSERT INTO category (title,is_published) VALUES ('Классические ковры',true) RETURNING id)
INSERT INTO carpet ("categoryId",title,price,stock,shape,is_published,is_handmade,color,material)
SELECT id,'Persian Silk',1250,12,'RECTANGLE',true,true,'Синий','Шёлк' FROM c;
COMMIT;
