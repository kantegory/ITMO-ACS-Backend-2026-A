import express from "express"
import cors from "cors"
import fs from "fs"
import path from "path"
import YAML from "yaml"
import swaggerUi from "swagger-ui-express"

const app = express()
app.use(cors())
app.use(express.json())

const specs = ["auth", "restaurant", "booking"]
for (const name of specs) {
  const doc = YAML.parse(fs.readFileSync(path.join(__dirname, "..", "openapi", `${name}.yaml`), "utf8"))
  app.get(`/api-docs/${name}.json`, (_req, res) => res.json(doc))
}
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(undefined, {
  explorer: true,
  customSiteTitle: "Restaurant Booking API",
  swaggerOptions: { urls: specs.map(name => ({ url: `/api-docs/${name}.json`, name })) }
}))

const AUTH = process.env.AUTH_URL || "http://auth:8001"
const RESTAURANT = process.env.RESTAURANT_URL || "http://restaurant:8002"
const BOOKING = process.env.BOOKING_URL || "http://booking:8003"

app.get("/healthz", (_req, res) => res.json({ status: "ok" }))
app.get("/health", (_req, res) => res.json({ status: "ok", version: process.env.APP_VERSION || "1.2.0" }))

const send = async (req: any, res: any, target: string) => {
  const url = target + req.originalUrl
  try {
    const body = req.method !== "GET" ? JSON.stringify(req.body) : undefined
    const r = await fetch(url, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {})
      },
      body
    })
    const text = await r.text()
    res.status(r.status)
    try { return res.json(JSON.parse(text)) } catch { return res.send(text) }
  } catch {
    return res.status(502).json({ error: { code: "GATEWAY_ERROR", message: "сервис недоступен", status: 502 } })
  }
}

app.use("/api/v1/auth", (req, res) => send(req, res, AUTH))
app.use("/api/v1/users", (req, res) => send(req, res, AUTH))
app.use("/api/v1/cuisines", (req, res) => send(req, res, RESTAURANT))
app.use("/api/v1/dishes", (req, res) => send(req, res, RESTAURANT))
app.use("/api/v1/photos", (req, res) => send(req, res, RESTAURANT))
app.use("/api/v1/reservations", (req, res) => send(req, res, BOOKING))
app.use("/api/v1/reviews", (req, res) => send(req, res, BOOKING))
app.use("/api/v1/restaurants", (req, res) => {
  if (req.path.includes("/reviews")) return send(req, res, BOOKING)
  return send(req, res, RESTAURANT)
})

app.listen(3000, () => console.log("api-gateway: http://localhost:3000"))