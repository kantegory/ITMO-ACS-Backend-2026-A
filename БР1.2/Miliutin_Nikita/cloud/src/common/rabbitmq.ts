import amqp, { Channel } from "amqplib";
import { EXCHANGE_NAME } from "./events";

export const connectRabbit = async (): Promise<Channel> => {
  const url = process.env.RABBITMQ_URL || "amqp://guest:guest@rabbitmq:5672";
  const connection = await amqp.connect(url);
  const channel = await connection.createChannel();

  connection.on("error", (err) => console.error("RabbitMQ connection error", err.message));
  channel.on("error", (err) => console.error("RabbitMQ channel error", err.message));
  channel.on("close", () => process.exit(1));
  connection.on("close", () => process.exit(1));

  await channel.assertExchange(EXCHANGE_NAME, "topic", { durable: true });
  return channel;
};

export const publishJson = (channel: Channel, routingKey: string, payload: unknown): boolean =>
  channel.publish(EXCHANGE_NAME, routingKey, Buffer.from(JSON.stringify(payload)), {
    contentType: "application/json",
    deliveryMode: 2,
    timestamp: Date.now()
  });
