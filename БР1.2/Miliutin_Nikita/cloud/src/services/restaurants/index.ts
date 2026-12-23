import cors from "cors";
import express, { Request, Response } from "express";
import { databaseHealth, db, positiveId } from "../../common/db";
import { error, ok } from "../../common/http";

const app = express();
const PORT = Number(process.env.PORT) || 4002;

app.use(cors());
app.use(express.json());

app.get("/health", databaseHealth("restaurants"));

app.get("/restaurants", async (req: Request, res: Response) => {
  const { city, cuisine, price_category } = req.query;
  const { rows } = await db.query(
    `SELECT * FROM restaurants
     WHERE ($1::text IS NULL OR lower(city) = lower($1))
       AND ($2::text IS NULL OR $2 = ANY(cuisines))
       AND ($3::text IS NULL OR price_category = $3)
     ORDER BY id`,
    [city ? String(city) : null, cuisine ? String(cuisine) : null, price_category ? String(price_category) : null]
  );
  return ok(res, rows);
});

app.get(["/restaurants/:id", "/internal/restaurants/:id"], async (req: Request, res: Response) => {
  const { rows: [restaurant] } = await db.query("SELECT * FROM restaurants WHERE id = $1", [positiveId(req.params.id)]);
  return restaurant ? ok(res, restaurant) : error(res, 404, "Ресторан не найден");
});

app.listen(PORT, () => console.log(`Restaurant Service started on ${PORT}`));
