BEGIN;
WITH c AS (INSERT INTO category (title,is_published)
 SELECT 'Lab8',true WHERE NOT EXISTS (SELECT 1 FROM category) RETURNING id)
INSERT INTO carpet ("categoryId",title,price,stock,shape,is_published,is_handmade,color,material)
SELECT id,'Lab8-'||i,1250,10000,'RECTANGLE',true,true,'Blue','Silk'
FROM c CROSS JOIN generate_series(1,20) AS i;
COMMIT;
