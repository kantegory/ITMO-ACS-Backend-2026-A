// Мок gateway + 4 сервисов (только для локальной проверки сценариев k6 ДЗ10).
// Реализует ровно те методы/пути/ответы, на которые опираются load-test.js и
// load-test-reviews.js: login, users/me, users, restaurants*, reviews*,
// reservations*. Бизнес-ошибки — по правилам сервисов (HTTP 200 + error: CODE).
//
// Запуск: node mock-gateway.js [port]   (по умолчанию 18010)
// Прогон: k6 run -e BASE_URL=http://127.0.0.1:18010 -e PROFILE=load \
//           -e MAX_ACTIVE_RESERVATIONS=3 project/load-tests/load-test.js

const express = require("express");

const port = Number(process.argv[2] || 18010);
const app = express();
app.use(express.json({ limit: "1mb" }));

const state = {
  tokens: new Map(), // token -> userId
  seq: 100,
  users: [
    { id: 1, fullName: "Doc Tester", email: "doctest@example.com", password: "secret123" },
    { id: 2, fullName: "Load Test", email: "loadtest@example.com", password: "loadtest123" },
  ],
  restaurants: [
    {
      id: 1,
      name: "Doc Bistro",
      description: "Ресторан из ДЗ9",
      address: "ул. Тестовая, 1",
      city: "Санкт-Петербург",
      district: "Центральный",
      cuisineType: "European",
      priceCategory: "medium",
      phone: "+7-999-000-00-00",
      openingTime: "10:00",
      closingTime: "23:00",
    },
  ],
  tables: [
    { id: 1, restaurantId: 1, tableNumber: "A1", capacity: 4, locationDescription: "У окна", status: "active" },
  ],
  menu: [
    { id: 1, restaurantId: 1, name: "Pasta Carbonara", description: "паста", price: 12.5, category: "main", isAvailable: true },
  ],
  reviews: [{ id: 1, userId: 1, restaurantId: 1, rating: 5, comment: "great" }],
  reservations: [
    {
      id: 1,
      userId: 1,
      tableId: 1,
      reservationDate: "2026-12-20",
      startTime: "18:00",
      endTime: "20:00",
      guestsCount: 2,
      status: "cancelled",
    },
  ],
};

function jsonAuth(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const userId = state.tokens.get(token);
  if (!userId) return res.status(401).json({ message: "Unauthorized: no token provided" });
  req.userId = userId;
  next();
}

// gateway: /api/users/* защищён JWT
app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  const user = state.users.find((u) => u.email === email);
  if (!user) return res.json({ message: "User is not found" });
  if (user.password !== password) return res.json({ message: "Password or email is incorrect" });
  // небольшая «имитация bcrypt» (10–25 мс), чтобы latency логина была осмысленной
  setTimeout(() => {
    const token = `mock.${user.id}.${++state.seq}`;
    state.tokens.set(token, user.id);
    res.json({ accessToken: token });
  }, 10 + Math.random() * 15);
});

app.get("/api/users/me", jsonAuth, (req, res) => {
  const u = state.users.find((x) => x.id === req.userId);
  res.json(u ? { id: u.id, fullName: u.fullName, email: u.email } : null);
});

app.post("/api/users", jsonAuth, (req, res) => {
  const { fullName, email, password } = req.body || {};
  if (state.users.some((u) => u.email === email)) {
    return res.status(500).json({ error: "duplicate key value violates unique constraint" });
  }
  const user = { id: ++state.seq, fullName, email, password };
  state.users.push(user);
  res.json(user);
});

app.get("/api/users", jsonAuth, (req, res) =>
  res.json(state.users.map((u) => ({ id: u.id, fullName: u.fullName, email: u.email }))),
);

app.get("/api/restaurants", (req, res) => {
  const city = String(req.query.city || "").toLowerCase();
  res.json(state.restaurants.filter((r) => !city || r.city.toLowerCase().includes(city)));
});

app.get("/api/restaurants/:id", (req, res) => {
  res.json(state.restaurants.find((r) => r.id === Number(req.params.id)) || null);
});

app.post("/api/restaurants", (req, res) => {
  const restaurant = { id: ++state.seq, ...req.body };
  state.restaurants.push(restaurant);
  res.json(restaurant);
});

app.get("/api/restaurants/:id/tables", (req, res) => {
  res.json(state.tables.filter((t) => t.restaurantId === Number(req.params.id)));
});

app.post("/api/restaurants/:id/tables", (req, res) => {
  const table = { id: ++state.seq, restaurantId: Number(req.params.id), ...req.body };
  state.tables.push(table);
  res.json(table);
});

app.get("/api/restaurants/:id/menu", (req, res) => {
  res.json(state.menu.filter((m) => m.restaurantId === Number(req.params.id)));
});

app.get("/api/restaurants/:id/photos", (req, res) => res.json([]));

app.get("/api/reviews/restaurant/:restaurantId", (req, res) => {
  const restId = Number(req.params.restaurantId);
  const reviews = state.reviews.filter((r) => r.restaurantId === restId).slice().reverse();
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : NaN;
  res.json({
    restaurantId: restId,
    averageRating: Number.isNaN(avg) ? null : Number(avg.toFixed(1)),
    totalReviews: reviews.length,
    reviews,
  });
});

app.post("/api/reviews", jsonAuth, (req, res) => {
  const { userId, restaurantId, rating, comment } = req.body || {};
  if (rating < 1 || rating > 5) return res.json({ message: "Rating must be between 1 and 5", error: "INVALID_RATING" });
  if (state.reviews.some((r) => r.userId === userId && r.restaurantId === restaurantId)) {
    return res.json({ message: "User already reviewed this restaurant", error: "REVIEW_ALREADY_EXISTS" });
  }
  const review = { id: ++state.seq, userId, restaurantId, rating, comment };
  state.reviews.push(review);
  res.json({ success: true, review });
});

app.get("/api/reservations", jsonAuth, (req, res) => res.json(state.reservations));

app.post("/api/reservations", jsonAuth, (req, res) => {
  const { userId, tableId, reservationDate, startTime, endTime, guestsCount } = req.body || {};
  if (!state.users.some((u) => u.id === userId)) return res.json({ message: "User not found", error: "USER_NOT_FOUND" });
  const table = state.tables.find((t) => t.id === tableId);
  if (!table) return res.json({ message: "Table not found", error: "TABLE_NOT_FOUND" });
  if (guestsCount > table.capacity) {
    return res.json({
      message: `Guests count exceeds table capacity. Max capacity: ${table.capacity}`,
      error: "TABLE_CAPACITY_EXCEEDED",
    });
  }
  const reservation = { id: ++state.seq, userId, tableId, reservationDate, startTime, endTime, guestsCount, status: "confirmed" };
  state.reservations.push(reservation);
  res.json({ success: true, reservation });
});

app.delete("/api/reservations/:id", jsonAuth, (req, res) => {
  const r = state.reservations.find((x) => x.id === Number(req.params.id));
  if (!r) return res.json({ message: "Reservation not found", error: "RESERVATION_NOT_FOUND" });
  r.status = "cancelled";
  res.json({ success: true, message: "Reservation cancelled", reservation: { id: r.id, status: r.status } });
});

app.listen(port, "127.0.0.1", () => console.log(`mock-gateway on http://127.0.0.1:${port}`));
