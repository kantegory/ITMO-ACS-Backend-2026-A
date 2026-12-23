import cors from "cors";
import express, { Request, Response } from "express";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { databaseHealth, db, positiveId } from "../../common/db";
import { created, error, ok } from "../../common/http";

const app = express();
const PORT = Number(process.env.PORT) || 4001;
const deriveKey = promisify(scrypt);
const publicColumns = "id, full_name, email, phone";

const hashPassword = async (password: string): Promise<string> => {
  const salt = randomBytes(16).toString("hex");
  const key = await deriveKey(password, salt, 64) as Buffer;
  return `${salt}:${key.toString("hex")}`;
};

const verifyPassword = async (password: string, hash: string): Promise<boolean> => {
  const [salt, encodedKey] = hash.split(":");
  const expected = Buffer.from(encodedKey, "hex");
  const actual = await deriveKey(password, salt, expected.length) as Buffer;
  return timingSafeEqual(expected, actual);
};

app.use(cors());
app.use(express.json());

app.get("/health", databaseHealth("auth"));

app.post("/auth/register", async (req: Request, res: Response) => {
  const { full_name, email, password, phone } = req.body ?? {};
  if (
    typeof full_name !== "string" || !full_name ||
    typeof email !== "string" || !email ||
    typeof password !== "string" || !password ||
    (phone != null && typeof phone !== "string")
  ) {
    return error(res, 400, "Некорректные данные");
  }

  const { rows: [user] } = await db.query(
    `INSERT INTO users (full_name, email, password_hash, phone)
     VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING ${publicColumns}`,
    [full_name, email, await hashPassword(password), phone || null]
  );

  if (!user) {
    return error(res, 409, "Пользователь с таким email уже существует");
  }
  return created(res, { message: "Пользователь зарегистрирован", token: `user-${user.id}`, user });
});

app.post("/auth/login", async (req: Request, res: Response) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== "string" || typeof password !== "string") {
    return error(res, 401, "Неверный логин или пароль");
  }

  const { rows: [record] } = await db.query(
    `SELECT ${publicColumns}, password_hash FROM users WHERE email = $1`,
    [email]
  );

  if (!record || !await verifyPassword(password, record.password_hash)) {
    return error(res, 401, "Неверный логин или пароль");
  }

  const { password_hash, ...user } = record;
  return ok(res, { message: "Успешный вход", token: `user-${user.id}`, user });
});

app.get("/auth/me", async (req: Request, res: Response) => {
  const id = positiveId(req.header("Authorization")?.match(/^Bearer user-(\d+)$/)?.[1]);
  const { rows: [user] } = await db.query(`SELECT ${publicColumns} FROM users WHERE id = $1`, [id]);
  return user ? ok(res, user) : error(res, 401, "Пользователь не авторизован");
});

app.get("/internal/users/:id", async (req: Request, res: Response) => {
  const { rows: [user] } = await db.query(
    `SELECT ${publicColumns} FROM users WHERE id = $1`,
    [positiveId(req.params.id)]
  );
  return user ? ok(res, user) : error(res, 404, "Пользователь не найден");
});

app.listen(PORT, () => console.log(`Auth Service started on ${PORT}`));
