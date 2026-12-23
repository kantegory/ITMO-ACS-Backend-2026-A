import cors from "cors";
import express, { Request, Response } from "express";
import { databaseHealth, db, positiveId } from "../../common/db";
import { error, ok } from "../../common/http";

const app = express();
const PORT = Number(process.env.PORT) || 4003;

app.use(cors());
app.use(express.json());

app.get("/health", databaseHealth("tables"));

app.get("/restaurants/:restaurantId/tables", async (req: Request, res: Response) => {
  const { rows } = await db.query(
    "SELECT * FROM restaurant_tables WHERE restaurant_id = $1 ORDER BY id",
    [positiveId(req.params.restaurantId)]
  );
  return ok(res, rows);
});

app.get("/internal/restaurants/:restaurantId/tables/:tableId", async (req: Request, res: Response) => {
  const { rows: [table] } = await db.query(
    "SELECT * FROM restaurant_tables WHERE restaurant_id = $1 AND id = $2 AND is_active",
    [positiveId(req.params.restaurantId), positiveId(req.params.tableId)]
  );
  return table ? ok(res, table) : error(res, 404, "Столик не найден");
});

app.listen(PORT, () => console.log(`Table Service started on ${PORT}`));
