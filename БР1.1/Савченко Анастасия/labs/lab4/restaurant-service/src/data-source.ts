import "reflect-metadata"
import { readFileSync } from "fs"
import { DataSource } from "typeorm"
import { Restaurant } from "./models/restaurant.entity"
import { Cuisine } from "./models/cuisine.entity"
import { RestaurantCuisine } from "./models/restaurant-cuisine.entity"
import { Table } from "./models/table.entity"
import { MenuItem } from "./models/menu-item.entity"
import { RestaurantPhoto } from "./models/restaurant-photo.entity"

export const AppDataSource = new DataSource({
  type: "postgres",
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 5432,
  username: process.env.DB_USER || "postgres",
  password: process.env.DB_PASS || "postgres",
  database: process.env.DB_NAME || "restaurant_db",
  ssl: process.env.DB_SSL_CA ? { ca: readFileSync(process.env.DB_SSL_CA, "utf-8") } : false,
  synchronize: true,
  entities: [Restaurant, Cuisine, RestaurantCuisine, Table, MenuItem, RestaurantPhoto]
})