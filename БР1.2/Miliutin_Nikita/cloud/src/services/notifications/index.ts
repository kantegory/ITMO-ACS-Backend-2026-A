import cors from "cors";
import express, { Request, Response } from "express";
import { databaseHealth, db } from "../../common/db";
import { EXCHANGE_NAME, DomainEvent, ReservationPayload } from "../../common/events";
import { connectRabbit } from "../../common/rabbitmq";

const app = express();
const PORT = Number(process.env.PORT) || 4005;
const QUEUE_NAME = "notification-service.reservation-events";

app.use(cors());
app.use(express.json());

const start = async (): Promise<void> => {
  const channel = await connectRabbit();
  await channel.assertQueue(QUEUE_NAME, { durable: true });
  await channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, "reservation.*");
  await channel.prefetch(1);
  await channel.consume(QUEUE_NAME, async (message) => {
    if (!message) {
      return;
    }

    let event: DomainEvent<ReservationPayload>;
    try {
      event = JSON.parse(message.content.toString());
      if (!event.event_id || !Number.isInteger(event.payload?.user_id) ||
          !Number.isInteger(event.payload?.reservation_id) ||
          (event.event_type !== "reservation.created" && event.event_type !== "reservation.cancelled")) {
        throw new Error("Invalid reservation event");
      }
    } catch (err) {
      console.error("Invalid notification message", err);
      channel.nack(message, false, false);
      return;
    }

    try {
      const text = event.event_type === "reservation.created"
        ? `Бронирование #${event.payload.reservation_id} подтверждено`
        : `Бронирование #${event.payload.reservation_id} отменено`;

      await db.query(
        `INSERT INTO notifications (user_id, type, message, source_event_id)
         VALUES ($1, $2, $3, $4) ON CONFLICT (source_event_id) DO NOTHING`,
        [event.payload.user_id, event.event_type, text, event.event_id]
      );
      channel.ack(message);
    } catch (err) {
      console.error("Could not save notification", err);
      // RabbitMQ redelivers the unacknowledged message after the consumer restarts.
      process.exit(1);
    }
  });

  app.get("/health", databaseHealth("notifications"));
  app.get("/notifications", async (_req: Request, res: Response) => {
    const { rows } = await db.query("SELECT * FROM notifications ORDER BY id");
    return res.json(rows);
  });

  app.listen(PORT, () => console.log(`Notification Service started on ${PORT}`));
};

start().catch((err) => {
  console.error("Notification Service failed to start", err);
  process.exit(1);
});
