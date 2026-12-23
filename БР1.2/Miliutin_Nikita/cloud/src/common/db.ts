import { Request, Response } from "express";
import { Pool } from "pg";
import { error, ok } from "./http";

export const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 3000,
  statement_timeout: 3000
});

db.on("error", (err) => console.error("PostgreSQL connection error", err.message));

export const databaseHealth = (service: string) => async (_req: Request, res: Response) => {
  try {
    await db.query("SELECT 1");
    return ok(res, { service, status: "ok" });
  } catch {
    return error(res, 503, "База данных недоступна");
  }
};

export const positiveId = (value: unknown): number | null => {
  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }

  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null;
};
