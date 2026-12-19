import cors from "cors";
import express, { Request, Response } from "express";
import { databaseHealth, db, positiveId } from "../../common/db";
import { createEvent } from "../../common/events";
import { created, error, ok, parseJsonResponse } from "../../common/http";
import { connectRabbit, publishJson } from "../../common/rabbitmq";

interface Table {
  capacity: number;
}

const app = express();
const PORT = Number(process.env.PORT) || 4004;
const RESTAURANT_SERVICE_URL = process.env.RESTAURANT_SERVICE_URL || "http://restaurants:4002";
const TABLE_SERVICE_URL = process.env.TABLE_SERVICE_URL || "http://tables:4003";

const getUserId = async (req: Request): Promise<number | null> => {
  const id = positiveId(req.header("Authorization")?.match(/^Bearer user-(\d+)$/)?.[1]);
  if (id === null) {
    return null;
  }

  const { rowCount } = await db.query("SELECT 1 FROM users WHERE id = $1", [id]);
  return rowCount ? id : null;
};

const parseDate = (value: unknown): Date | null => {
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value)) {
    return null;
  }

  const date = new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

app.use(cors());
app.use(express.json());

const start = async (): Promise<void> => {
  const channel = await connectRabbit();

  app.get("/health", databaseHealth("reservations"));

  app.get("/reservations/my", async (req: Request, res: Response) => {
    const userId = await getUserId(req);
    if (!userId) {
      return error(res, 401, "Пользователь не авторизован");
    }

    const { rows } = await db.query("SELECT * FROM reservations WHERE user_id = $1 ORDER BY id", [userId]);
    return ok(res, rows);
  });

  app.post("/reservations", async (req: Request, res: Response) => {
    const userId = await getUserId(req);
    if (!userId) {
      return error(res, 401, "Пользователь не авторизован");
    }

    const data = req.body ?? {};
    const restaurantId = positiveId(data.restaurant_id);
    const tableId = positiveId(data.table_id);
    const guestCount = positiveId(data.guest_count);
    const reservationDate = parseDate(data.reservation_datetime);
    if (!restaurantId || !tableId || !guestCount || !reservationDate) {
      return error(res, 400, "Некорректные данные");
    }

    const restaurantResponse = await fetch(`${RESTAURANT_SERVICE_URL}/internal/restaurants/${restaurantId}`);
    if (restaurantResponse.status === 404) {
      return error(res, 404, "Ресторан не найден");
    }
    if (!restaurantResponse.ok) {
      return error(res, 503, "Сервис ресторанов недоступен");
    }

    const tableResponse = await fetch(`${TABLE_SERVICE_URL}/internal/restaurants/${restaurantId}/tables/${tableId}`);
    if (tableResponse.status === 404) {
      return error(res, 404, "Столик не найден");
    }
    if (!tableResponse.ok) {
      return error(res, 503, "Сервис столиков недоступен");
    }

    const table = await parseJsonResponse<Table>(tableResponse);
    if (guestCount > table.capacity) {
      return error(res, 400, "Количество гостей превышает вместимость столика");
    }

    const { rows: [reservation] } = await db.query(
      `INSERT INTO reservations (user_id, restaurant_id, table_id, reservation_datetime, guest_count)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (table_id, reservation_datetime) WHERE status = 'confirmed' DO NOTHING
       RETURNING *`,
      [userId, restaurantId, tableId, reservationDate.toISOString(), guestCount]
    );

    if (!reservation) {
      return error(res, 409, "Столик уже забронирован");
    }

    publishJson(channel, "reservation.created", createEvent("reservation.created", {
      reservation_id: reservation.id,
      user_id: userId,
      restaurant_id: restaurantId,
      table_id: tableId,
      reservation_datetime: reservationDate.toISOString(),
      guest_count: guestCount,
      status: "confirmed"
    }));

    return created(res, { message: "Бронирование создано", reservation });
  });

  app.delete("/reservations/:id", async (req: Request, res: Response) => {
    const userId = await getUserId(req);
    if (!userId) {
      return error(res, 401, "Пользователь не авторизован");
    }

    const id = positiveId(req.params.id);
    if (!id) {
      return error(res, 404, "Бронирование не найдено");
    }

    const { rowCount } = await db.query(
      `UPDATE reservations SET status = 'cancelled'
       WHERE id = $1 AND user_id = $2 AND status = 'confirmed'`,
      [id, userId]
    );
    if (rowCount) {
      publishJson(channel, "reservation.cancelled", createEvent("reservation.cancelled", {
        reservation_id: id,
        user_id: userId,
        status: "cancelled"
      }));
    } else {
      const { rows: [reservation] } = await db.query("SELECT user_id FROM reservations WHERE id = $1", [id]);
      if (!reservation) {
        return error(res, 404, "Бронирование не найдено");
      }
      if (reservation.user_id !== userId) {
        return error(res, 403, "Нельзя отменить чужое бронирование");
      }
    }

    return ok(res, { message: "Бронирование отменено" });
  });

  app.listen(PORT, () => console.log(`Reservation Service started on ${PORT}`));
};

start().catch((err) => {
  console.error("Reservation Service failed to start", err);
  process.exit(1);
});
